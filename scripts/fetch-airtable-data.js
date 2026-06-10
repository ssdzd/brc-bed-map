#!/usr/bin/env node

/**
 * Fetch Camp Data from Airtable and Save to Static Snapshot
 *
 * This script refreshes the static fallback snapshot used when the live
 * Airtable fetch fails in production (offline, rate-limited, etc.).
 *
 * PII FIREWALL: it must only ever talk to the PII-free synced base and only
 * write the whitelisted public fields (camp name, address, BED status) — the
 * snapshot is committed to the repo and served publicly.
 *
 * Usage: cd app && npm run update-data
 *
 * Prerequisites:
 * - Create a .env file in /app/ with:
 *   VITE_AIRTABLE_BASE_ID=your_synced_base_id
 *   VITE_AIRTABLE_TABLE_NAME=2026
 *   VITE_AIRTABLE_PAT=your_read_only_personal_access_token
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const dotenv = require('../app/node_modules/dotenv');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables from /app/.env
const envPath = path.resolve(__dirname, '../app/.env');
dotenv.config({ path: envPath });

const AIRTABLE_BASE_URL = 'https://api.airtable.com/v0';

// Airtable configuration from environment variables
const AIRTABLE_CONFIG = {
  baseId: process.env.VITE_AIRTABLE_BASE_ID,
  tableName: process.env.VITE_AIRTABLE_TABLE_NAME || '2026',
  pat: process.env.VITE_AIRTABLE_PAT
};

// PII firewall: the only Airtable fields this script may request or store.
// Do NOT add fields without a security review — the snapshot is public.
const PUBLIC_FIELDS = ['Camp Name', 'Placement Address', 'Status'];

// Output file path
const OUTPUT_FILE = path.resolve(__dirname, '../app/src/data/camps-snapshot.json');

// Validate configuration
const validateConfig = () => {
  const missing = [];
  if (!AIRTABLE_CONFIG.baseId) missing.push('VITE_AIRTABLE_BASE_ID');
  if (!AIRTABLE_CONFIG.pat) missing.push('VITE_AIRTABLE_PAT');

  if (missing.length > 0) {
    console.error('❌ Missing Airtable configuration:', missing.join(', '));
    console.error('\nPlease create a .env file in /app/ with:');
    console.error('  VITE_AIRTABLE_BASE_ID=your_synced_base_id');
    console.error('  VITE_AIRTABLE_TABLE_NAME=2026');
    console.error('  VITE_AIRTABLE_PAT=your_read_only_personal_access_token');
    process.exit(1);
  }
};

// Create headers for Airtable API requests
const createHeaders = () => ({
  'Authorization': `Bearer ${AIRTABLE_CONFIG.pat}`,
  'Content-Type': 'application/json'
});

// Map Airtable status values to BED status
const mapStatusToBedStatus = (airtableStatus) => {
  if (!airtableStatus) return 'none';

  const status = airtableStatus.toLowerCase();
  switch (status) {
    case 'orange':
      return 'registered';
    case 'purple':
      return 'consent_policy';
    case 'pink':
    case 'hot pink':
      return 'bed_talk';
    case 'gray':
    case 'grey':
    default:
      return 'none';
  }
};

// Round time to nearest standard block time based on street
const roundToNearestBlockTime = (timeStr, street) => {
  const [hours, minutes] = timeStr.split(':').map(Number);

  // Different intervals for different streets
  let standardMinutes;
  if (['Esplanade', 'A', 'B', 'C', 'D', 'E'].includes(street.toUpperCase())) {
    standardMinutes = [0, 30];
  } else {
    standardMinutes = [0, 15, 30, 45];
  }

  let nearestMinute = standardMinutes[0];
  let minDiff = Math.abs(minutes - standardMinutes[0]);

  for (const stdMin of standardMinutes) {
    const diff = Math.abs(minutes - stdMin);
    if (diff < minDiff) {
      minDiff = diff;
      nearestMinute = stdMin;
    }
  }

  return `${hours}:${nearestMinute.toString().padStart(2, '0')}`;
};

// Normalize address format
const normalizeAddress = (address) => {
  if (!address || typeof address !== 'string') return '';

  const trimmed = address.trim();

  if (trimmed.toLowerCase().includes('null') ||
      trimmed.toLowerCase().includes('don\'t know') ||
      trimmed.toLowerCase().includes('unknown') ||
      trimmed === '') {
    return '';
  }

  if (trimmed.toLowerCase().includes('airport')) {
    return 'BRC Airport';
  }

  const geographicQuarterMatch = trimmed.match(/^(\d{1,2}:\d{2})\s*(&|and)\s*([A-G])([+-])$/i);
  if (geographicQuarterMatch) {
    const time = geographicQuarterMatch[1];
    const street = geographicQuarterMatch[3];
    const direction = geographicQuarterMatch[4];
    return `${time} & ${street.toUpperCase()}${direction}`;
  }

  const timeStreetMatch = trimmed.match(/^(\d{1,2}:\d{2})\s*(&|and)\s*([A-L]|Esplanade)$/i);
  if (timeStreetMatch) {
    const time = timeStreetMatch[1];
    const street = timeStreetMatch[3];
    const roundedTime = roundToNearestBlockTime(time, street);
    return `${roundedTime} & ${street.toUpperCase()}`;
  }

  const streetTimeMatch = trimmed.match(/^([A-L]|Esplanade)\s*(&|and)\s*(\d{1,2}:\d{2})$/i);
  if (streetTimeMatch) {
    const street = streetTimeMatch[1];
    const time = streetTimeMatch[3];
    const roundedTime = roundToNearestBlockTime(time, street);
    return `${roundedTime} & ${street.toUpperCase()}`;
  }

  const streetSpaceTimeMatch = trimmed.match(/^([A-L]|Esplanade)\s+(\d{1,2}:\d{2})$/i);
  if (streetSpaceTimeMatch) {
    const street = streetSpaceTimeMatch[1];
    const time = streetSpaceTimeMatch[2];
    const roundedTime = roundToNearestBlockTime(time, street);
    return `${roundedTime} & ${street.toUpperCase()}`;
  }

  const malformedMatch = trimmed.match(/^(\d{1,2})\s*&\s*([A-L]|Esplanade)$/i);
  if (malformedMatch) {
    const hour = malformedMatch[1];
    const street = malformedMatch[2];
    const time = `${hour}:00`;
    const roundedTime = roundToNearestBlockTime(time, street);
    return `${roundedTime} & ${street.toUpperCase()}`;
  }

  return '';
};

// Transform Airtable record to match our data structure
//
// PII FIREWALL: strict whitelist — only camp name, address, and BED status
// may pass through, never contact info. The output is committed and public.
const transformRecord = (record) => {
  const fields = record.fields;

  const originalAddress = fields['Placement Address'] || '';
  const normalizedAddress = normalizeAddress(originalAddress);

  return {
    id: record.id,
    camp_name: fields['Camp Name'] || '',
    placement_address: normalizedAddress,
    original_address: originalAddress,
    bed_status: mapStatusToBedStatus(fields['Status']),
    last_updated: record.modifiedTime || null,
    created_at: record.createdTime || null
  };
};

// Fetch all camps from Airtable
const fetchCamps = async () => {
  const url = `${AIRTABLE_BASE_URL}/${AIRTABLE_CONFIG.baseId}/${AIRTABLE_CONFIG.tableName}`;

  try {
    let allRecords = [];
    let offset = null;

    do {
      const params = new URLSearchParams();
      // Request only the public fields so PII never transits the wire
      PUBLIC_FIELDS.forEach(field => params.append('fields[]', field));
      if (offset) params.append('offset', offset);

      const response = await fetch(`${url}?${params}`, {
        headers: createHeaders()
      });

      if (!response.ok) {
        throw new Error(`Airtable API error: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      allRecords = allRecords.concat(data.records || []);
      offset = data.offset;

      if (offset) {
        console.log(`📥 Fetched ${allRecords.length} records, continuing...`);
      }

    } while (offset);

    return allRecords.map(transformRecord);

  } catch (error) {
    throw error;
  }
};

// Main function
const main = async () => {
  console.log('🚀 Starting Airtable data fetch...\n');

  // Validate configuration
  validateConfig();

  console.log('✅ Configuration validated');
  console.log(`📊 Base ID: ${AIRTABLE_CONFIG.baseId}`);
  console.log(`📋 Table: ${AIRTABLE_CONFIG.tableName}\n`);

  try {
    // Fetch camps from Airtable
    console.log('📥 Fetching camps from Airtable...');
    const camps = await fetchCamps();

    // Filter out camps with invalid addresses
    const validCamps = camps.filter(camp => {
      if (!camp.placement_address || camp.placement_address.trim() === '') {
        console.log(`⚠️  Skipping camp with empty address: ${camp.camp_name}`);
        return false;
      }
      return true;
    });

    console.log(`✅ Fetched ${validCamps.length} valid camps (${camps.length - validCamps.length} skipped)\n`);

    // Calculate statistics
    const stats = {
      none: 0,
      registered: 0,
      consent_policy: 0,
      bed_talk: 0
    };

    validCamps.forEach(camp => {
      stats[camp.bed_status] = (stats[camp.bed_status] || 0) + 1;
    });

    console.log('📊 Status Distribution:');
    console.log(`   🔘 None: ${stats.none}`);
    console.log(`   🟠 Registered: ${stats.registered}`);
    console.log(`   🟣 Consent Policy: ${stats.consent_policy}`);
    console.log(`   🩷 BED Talk: ${stats.bed_talk}\n`);

    // Create snapshot object
    const snapshot = {
      metadata: {
        generatedAt: new Date().toISOString(),
        source: 'airtable',
        tableName: AIRTABLE_CONFIG.tableName,
        totalCamps: validCamps.length,
        stats
      },
      camps: validCamps
    };

    // Write to file
    console.log(`💾 Writing snapshot to ${OUTPUT_FILE}...`);
    fs.writeFileSync(OUTPUT_FILE, JSON.stringify(snapshot, null, 2), 'utf8');

    console.log('✅ Snapshot saved successfully!\n');
    console.log('🎉 Done! You can now commit the updated camps-snapshot.json file.\n');

  } catch (error) {
    console.error('❌ Error fetching data from Airtable:', error.message);
    process.exit(1);
  }
};

// Run the script
main();

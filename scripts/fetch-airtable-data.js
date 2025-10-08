#!/usr/bin/env node

/**
 * Fetch Camp Data from Airtable and Save to Static Snapshot
 *
 * This script fetches the latest camp data from Airtable and saves it to
 * a static JSON file for use in production builds. This ensures that
 * Airtable credentials are never exposed in the production bundle.
 *
 * Usage: cd app && npm run update-data
 *
 * Prerequisites:
 * - Create a .env file in /app/ with:
 *   VITE_AIRTABLE_BASE_ID=your_base_id
 *   VITE_AIRTABLE_TABLE_NAME=2025
 *   VITE_AIRTABLE_PAT=your_personal_access_token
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
  tableName: process.env.VITE_AIRTABLE_TABLE_NAME || '2025',
  pat: process.env.VITE_AIRTABLE_PAT
};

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
    console.error('  VITE_AIRTABLE_BASE_ID=your_base_id');
    console.error('  VITE_AIRTABLE_TABLE_NAME=2025');
    console.error('  VITE_AIRTABLE_PAT=your_personal_access_token');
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
const transformRecord = (record) => {
  const fields = record.fields;

  const originalAddress = fields['Camp Address'] ||
                         fields['Placement Address'] ||
                         fields.placement_address ||
                         fields.address || '';

  let rawAddress = fields['Matched Polygon'] ||
                   fields['Camp Address copy'] ||
                   fields['Camp Address'] ||
                   fields['Placement Address'] ||
                   fields.placement_address ||
                   fields.address || '';

  if (typeof rawAddress === 'object' && rawAddress.value) {
    rawAddress = rawAddress.value;
  }

  const normalizedAddress = normalizeAddress(rawAddress);

  return {
    id: record.id,
    camp_name: fields['Camp Name'] || fields.camp_name || fields['Preferred Name'] || '',
    placement_address: normalizedAddress,
    original_address: originalAddress,
    bed_status: mapStatusToBedStatus(fields['Status'] || fields.bed_status || fields['BED Status']),
    user_name: fields['Preferred Name'] || fields['Full Name'] || fields.user_name || fields['Contact Name'] || '',
    email: fields['Email'] || fields.email || '',
    buddy_name: fields.buddy_name || fields['Buddy Name'] || null,
    phone: fields['Phone Number'] || fields.phone || null,
    pronouns: fields['Pronouns'] || fields.pronouns || null,
    camper_count: fields['Number of Campers'] || fields.camper_count || null,
    wants_buddy: fields['Do you want a BED Buddy?'] === 'HELL YES!' || fields['Do you want a BED Buddy?'] === 'Yes',
    last_updated: fields.last_updated || fields['Last Updated'] || record.modifiedTime,
    notes: fields.notes || fields['Notes'] || null,
    created_at: fields.created_at || fields['Created At'] || fields['Timestamp'] || record.createdTime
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
        baseId: AIRTABLE_CONFIG.baseId,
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

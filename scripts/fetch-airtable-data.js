#!/usr/bin/env node

/**
 * Fetch Camp Data from Airtable and Save to Static Snapshot
 *
 * This script refreshes the static fallback snapshot used when the live
 * Airtable fetch fails in production (offline, rate-limited, etc.).
 *
 * PII FIREWALL: it must only ever talk to the PII-free synced base and only
 * write the whitelisted public fields (camp name, address, BED status) — the
 * snapshot is committed to the repo and served publicly. The whitelist and
 * transform logic live in app/src/utils/airtableTransform.js, shared with
 * the browser client so the two firewalls cannot drift.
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

import { transformRecord, fetchAllRecords } from '../app/src/utils/airtableTransform.js';

const require = createRequire(import.meta.url);
const dotenv = require('../app/node_modules/dotenv');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables from /app/.env
const envPath = path.resolve(__dirname, '../app/.env');
dotenv.config({ path: envPath });

// Airtable configuration from environment variables
const AIRTABLE_CONFIG = {
  baseId: process.env.VITE_AIRTABLE_BASE_ID,
  tableName: process.env.VITE_AIRTABLE_TABLE_NAME || '2026',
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
    console.error('  VITE_AIRTABLE_BASE_ID=your_synced_base_id');
    console.error('  VITE_AIRTABLE_TABLE_NAME=2026');
    console.error('  VITE_AIRTABLE_PAT=your_read_only_personal_access_token');
    process.exit(1);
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
    // Fetch camps from Airtable (generous timeout — this runs locally)
    console.log('📥 Fetching camps from Airtable...');
    const records = await fetchAllRecords(AIRTABLE_CONFIG, { timeoutMs: 30000 });
    const camps = records.map(transformRecord);

    // Filter out camps with invalid addresses
    const validCamps = camps.filter(camp => {
      if (!camp.placement_address || camp.placement_address.trim() === '') {
        console.log(`⚠️  Skipping camp with unparseable address: ${camp.camp_name} ("${camp.original_address}")`);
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
    console.log('🎉 Done! Review the diff (public fields only — see SECURITY.md), then commit camps-snapshot.json.\n');

  } catch (error) {
    console.error('❌ Error fetching data from Airtable:', error.message);
    process.exit(1);
  }
};

// Run the script
main();

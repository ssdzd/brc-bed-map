# BED Map Data Updates Guide

This guide explains how camp data flows into the BED Map application and how to refresh the static fallback snapshot.

## Overview

The deployed map fetches **live data** from a PII-free Airtable synced base on page load, using a read-only Personal Access Token that is embedded in the bundle by design (see [SECURITY.md](SECURITY.md)). If the live fetch fails — offline, rate-limited, token revoked — the app silently falls back to a **static snapshot** bundled with the build.

The snapshot update workflow keeps that fallback fresh:
1. **Local only**: Maintainers run a script to fetch data from the synced base
2. **Commit snapshot**: The fetched data is saved to a JSON file
3. **Deploy**: The static JSON file is included in the production build

**PII firewall**: both the live client and the update script request and store ONLY camp name, placement address, and BED status. The Airtable base they talk to is a synced copy of a locked view that exposes only those fields — never contact information.

## Quick Start

```bash
cd app
npm run update-data   # Fetch latest data from Airtable
git add src/data/camps-snapshot.json
git commit -m "chore: Update camp data snapshot"
npm run deploy        # Deploy updated data to production
```

## Prerequisites

You need local Airtable credentials (never committed to version control):

1. Create `/app/.env` file (copy from `.env.example`):
```env
VITE_AIRTABLE_BASE_ID=your_synced_base_id_here
VITE_AIRTABLE_TABLE_NAME=2026
VITE_AIRTABLE_PAT=your_read_only_personal_access_token_here
```

2. Get your Airtable credentials from the Airtable admin:
   - **Base ID**: the PII-free **synced base** ID (not the source base)
   - **Table Name**: the table inside the synced base (e.g. `2026`)
   - **PAT (Personal Access Token)**: created at https://airtable.com/create/tokens
     - Scopes: `data.records:read` ONLY
     - Access: ONLY the synced base

## Updating Data

### Step 1: Fetch Latest Data

```bash
cd app
npm run update-data
```

This script will:
- Connect to Airtable using your local `.env` credentials
- Fetch only the whitelisted public fields (`Camp Name`, `Placement Address`, `Matched Polygon`, `Status`, `Last Updated`)
- Validate and normalize addresses
- Calculate statistics
- Save to `src/data/camps-snapshot.json`

### Step 2: Review Changes

Check what data changed:

```bash
git diff src/data/camps-snapshot.json
```

Verify:
- Total camp count makes sense
- Status distribution looks reasonable
- **No PII in the snapshot** — only camp name, address, status, and timestamps
- Timestamp is current

### Step 3: Commit Updated Snapshot

```bash
git add src/data/camps-snapshot.json
git commit -m "chore: Update camp data snapshot ($(date +%Y-%m-%d))"
```

### Step 4: Deploy to Production

```bash
npm run deploy
```

## Data Source Management

The application supports three data sources:

### 1. Airtable (Production Default)
- **URL**: Normal site URL (or `?source=airtable`)
- **Source**: Live API fetch from the PII-free synced base
- **Security**: ✅ Embedded PAT is read-only, scoped to public data only
- **Freshness**: Live, minus the Airtable view-sync interval
- **Failure mode**: Falls back to the static snapshot automatically

### 2. Static (Fallback)
- **URL**: Add `?source=static` to any page
- **Source**: `camps-snapshot.json` bundled with app
- **Speed**: ⚡ Instant loading
- **Offline**: ✅ Works offline

### 3. Mock (Testing)
- **URL**: Add `?source=mock` to any page
- **Source**: Generated mock data
- **Use case**: Development and testing

## Troubleshooting

### Error: Missing Airtable configuration

**Problem**: The script can't find your `.env` file or it's missing required variables.

**Solution**:
1. Create `/app/.env` file
2. Copy from `.env.example`
3. Fill in your Airtable credentials

### Error: Airtable API error (401 Unauthorized)

**Problem**: Your Personal Access Token is invalid or expired.

**Solution**:
1. Go to https://airtable.com/create/tokens
2. Create a new token with `data.records:read` scope, limited to the synced base
3. Update `VITE_AIRTABLE_PAT` in your `.env` file

### Error: Invalid address format

**Problem**: Some camps have addresses that can't be parsed.

**Solution**:
- Check the script output for warnings
- These camps will be skipped (not included in snapshot)
- Fix addresses in the source Airtable table and re-run after the view sync refreshes

### Snapshot file is empty or has 0 camps

**Problem**: No valid camps were fetched.

**Solution**:
1. Check your Airtable table name is correct
2. Verify the synced base has records (view sync may not have run yet)
3. Check the `Placement Address` field is populated
4. Review console output for errors

### Map data seems stale

The synced base lags the source table by Airtable's view-sync interval (manual to ~hourly depending on plan). Ask the Airtable admin to trigger a sync if needed.

## Security Best Practices

### ✅ DO

- Keep `.env` file local (never commit)
- Use a read-only PAT scoped ONLY to the PII-free synced base
- Review snapshot diffs before committing
- Rotate the PAT at the start of each season
- Audit the synced view's visible fields each season

### ❌ DON'T

- Commit `.env` file to git
- Use a token with access to the source base (it contains contact info)
- Use admin/write scopes for data fetching
- Add fields to the transform whitelist without a security review
- Let PII into the snapshot file — it is public

## Snapshot File Format

The `camps-snapshot.json` file has this structure:

```json
{
  "metadata": {
    "generatedAt": "2026-01-15T12:00:00.000Z",
    "source": "airtable",
    "tableName": "2026",
    "totalCamps": 87,
    "stats": {
      "none": 32,
      "registered": 18,
      "consent_policy": 22,
      "bed_talk": 15
    }
  },
  "camps": [
    {
      "id": "recABC123",
      "camp_name": "Example Camp",
      "placement_address": "3:00 & C",
      "original_address": "C & 3:00",
      "bed_status": "bed_talk",
      "last_updated": "2026-01-15T10:30:00.000Z",
      "created_at": "2026-01-01T00:00:00.000Z"
    }
  ]
}
```

## Update Schedule Recommendations

### Pre-Event (6-8 weeks before Burn)
- Weekly snapshot refreshes as camps register
- Monitor registration progress
- Fix any address parsing issues

### Event Week
- Refresh the snapshot before heading to the playa — connectivity on-site
  means most users will be served the fallback

### Post-Event
- Final update 1-2 weeks after event
- Archive data for historical reference

## Support

For issues or questions:
1. Check the main [CLAUDE.md](CLAUDE.md) documentation
2. Review [SECURITY.md](SECURITY.md) for the data security model
3. Check GitHub Issues for similar problems
4. Contact repository maintainers

## Related Documentation

- [CLAUDE.md](CLAUDE.md) - Main project documentation
- [SECURITY.md](SECURITY.md) - Security model and PII firewall rules
- [app/.env.example](app/.env.example) - Environment variables template
- [scripts/fetch-airtable-data.js](scripts/fetch-airtable-data.js) - Update script source code

# BED Map Data Updates Guide

This guide explains how to update the camp data in the BED Map application.

## Overview

For security reasons, the BED Map uses **static data** in production deployments. This prevents Airtable API credentials from being exposed in the deployed code.

The data update workflow is:
1. **Local only**: Maintainers run a script to fetch data from Airtable
2. **Commit snapshot**: The fetched data is saved to a JSON file
3. **Deploy**: The static JSON file is included in the production build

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
VITE_AIRTABLE_BASE_ID=your_base_id_here
VITE_AIRTABLE_TABLE_NAME=2025
VITE_AIRTABLE_PAT=your_personal_access_token_here
```

2. Get your Airtable credentials:
   - **Base ID**: Found in Airtable API documentation or URL
   - **Table Name**: Usually `2025` for current year data
   - **PAT (Personal Access Token)**: Create at https://airtable.com/create/tokens
     - Scopes needed: `data.records:read`
     - Access: Your specific base

## Updating Data

### Step 1: Fetch Latest Data

```bash
cd app
npm run update-data
```

This script will:
- Connect to Airtable using your local `.env` credentials
- Fetch all camp records from the specified table
- Validate and normalize addresses
- Calculate statistics
- Save to `src/data/camps-snapshot.json`

Expected output:
```
🚀 Starting Airtable data fetch...
✅ Configuration validated
📊 Base ID: app8o7h...
📋 Table: 2025

📥 Fetching camps from Airtable...
✅ Fetched 87 valid camps (3 skipped)

📊 Status Distribution:
   🔘 None: 32
   🟠 Registered: 18
   🟣 Consent Policy: 22
   🩷 BED Talk: 15

💾 Writing snapshot to /app/src/data/camps-snapshot.json...
✅ Snapshot saved successfully!
🎉 Done! You can now commit the updated camps-snapshot.json file.
```

### Step 2: Review Changes

Check what data changed:

```bash
git diff src/data/camps-snapshot.json
```

Verify:
- Total camp count makes sense
- Status distribution looks reasonable
- No sensitive data in the snapshot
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

This will:
1. Build the production bundle with the new snapshot
2. Push to GitHub Pages
3. Your site will update within a few minutes

## Data Source Management

The application supports three data sources:

### 1. Static (Production Default)
- **URL**: Normal site URL
- **Source**: `camps-snapshot.json` bundled with app
- **Security**: ✅ No API keys exposed
- **Speed**: ⚡ Instant loading
- **Offline**: ✅ Works offline

### 2. Airtable (Development/Testing Only)
- **URL**: Add `?source=airtable` to any page
- **Source**: Live Airtable API
- **Security**: ⚠️ Requires local `.env` file
- **Speed**: 🐌 Slower (API calls)
- **Use case**: Testing before updating snapshot

### 3. Mock (Testing)
- **URL**: Add `?source=mock` to any page
- **Source**: Generated mock data
- **Security**: ✅ No credentials needed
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
2. Create a new token with `data.records:read` scope
3. Update `VITE_AIRTABLE_PAT` in your `.env` file

### Error: Invalid address format

**Problem**: Some camps have addresses that can't be parsed.

**Solution**:
- Check the Airtable output for warnings
- These camps will be skipped (not included in snapshot)
- Fix addresses in Airtable and re-run update

### Snapshot file is empty or has 0 camps

**Problem**: No valid camps were fetched.

**Solution**:
1. Check your Airtable table name is correct
2. Verify the table has records
3. Check the "Matched Polygon" field is populated
4. Review console output for errors

## Security Best Practices

### ✅ DO

- Keep `.env` file local (never commit)
- Use restrictive Airtable PAT scopes (read-only)
- Review snapshot file before committing
- Rotate Airtable PAT periodically
- Use environment-specific tokens (dev vs prod)

### ❌ DON'T

- Commit `.env` file to git
- Share your PAT with others
- Use admin/write scopes for data fetching
- Include PII in snapshot file
- Push credentials to public repositories

## Snapshot File Format

The `camps-snapshot.json` file has this structure:

```json
{
  "metadata": {
    "generatedAt": "2025-01-15T12:00:00.000Z",
    "source": "airtable",
    "baseId": "app8o7h...",
    "tableName": "2025",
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
      "user_name": "Jane Doe",
      "email": "jane@example.com",
      "buddy_name": "John Smith",
      "phone": null,
      "pronouns": "she/her",
      "camper_count": 15,
      "wants_buddy": true,
      "last_updated": "2025-01-15T10:30:00.000Z",
      "notes": "Fully implemented program",
      "created_at": "2025-01-01T00:00:00.000Z"
    }
  ]
}
```

## Update Schedule Recommendations

### Pre-Event (6-8 weeks before Burn)
- Weekly updates as camps register
- Monitor registration progress
- Fix any address parsing issues

### Event Week
- Daily updates (morning and evening)
- Track real-time progress
- Quick turnaround for camp updates

### Post-Event
- Final update 1-2 weeks after event
- Archive data for historical reference
- Document lessons learned

## Advanced Usage

### Custom Data Filtering

Edit `/scripts/fetch-airtable-data.js` to add custom filtering:

```javascript
// Filter only camps with specific criteria
const filteredCamps = validCamps.filter(camp => {
  // Example: Only include camps with BED status
  return camp.bed_status !== 'none';
});
```

### Multiple Data Sources

You can maintain multiple snapshot files for different events:

1. Rename current snapshot: `camps-snapshot-2025.json`
2. Update script to output different file
3. Update `dataLoader.js` to load appropriate file

### Automated Updates

Set up GitHub Actions to auto-update data on schedule:

```yaml
# .github/workflows/update-data.yml
name: Update Camp Data
on:
  schedule:
    - cron: '0 0 * * *'  # Daily at midnight
  workflow_dispatch:  # Manual trigger

jobs:
  update:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - name: Setup Node
        uses: actions/setup-node@v3
      - name: Update data
        env:
          VITE_AIRTABLE_BASE_ID: ${{ secrets.AIRTABLE_BASE_ID }}
          VITE_AIRTABLE_PAT: ${{ secrets.AIRTABLE_PAT }}
        run: |
          cd app
          npm install
          npm run update-data
      - name: Commit and push
        run: |
          git config user.name "github-actions"
          git config user.email "github-actions@github.com"
          git add app/src/data/camps-snapshot.json
          git commit -m "chore: Auto-update camp data"
          git push
```

**Note**: This requires storing secrets in GitHub repository settings.

## Support

For issues or questions:
1. Check the main [CLAUDE.md](CLAUDE.md) documentation
2. Review Airtable API documentation
3. Check GitHub Issues for similar problems
4. Contact repository maintainers

## Related Documentation

- [CLAUDE.md](CLAUDE.md) - Main project documentation
- [app/.env.example](app/.env.example) - Environment variables template
- [scripts/fetch-airtable-data.js](scripts/fetch-airtable-data.js) - Update script source code

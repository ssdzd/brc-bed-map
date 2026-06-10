---
description: Fetch latest camp data from Airtable and update the static fallback snapshot
---

Update the camps-snapshot.json file (the static fallback used when the live
Airtable fetch fails in production) with the latest data from the PII-free
synced base.

Prerequisites:
- You must have a local .env file with Airtable credentials for the synced base
- VITE_AIRTABLE_BASE_ID, VITE_AIRTABLE_TABLE_NAME, and VITE_AIRTABLE_PAT must be set

Steps:
1. Navigate to the app directory
2. Verify .env file exists with valid credentials
3. Run npm run update-data
4. Review the changes to app/src/data/camps-snapshot.json — it must contain
   ONLY camp name, address, status, and timestamps (no PII; see SECURITY.md)
5. Commit the updated snapshot file if the data looks correct
6. Deploy with the deploy command

Note: This command only works locally. Never commit the .env file with credentials.

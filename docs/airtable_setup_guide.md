# Airtable Setup Guide for BRC BED Map

## Architecture: PII-free synced base

The app never connects to the source Airtable table (which holds camp
organizers' contact information). Instead it reads from a **synced base**
containing only the three public fields. Setup is done once per season by the
Airtable admin:

1. **Create a locked view** on the source table that shows ONLY these fields
   (hide everything else — view sync only carries visible fields):
   - `Camp Name`
   - `Placement Address`
   - `Status`
   - `Matched Polygon` (strongly recommended — the cleaned/canonical address
     your matching process produces; without it, camps whose raw address the
     app can't parse may be misplaced)
   - `Last Updated` (optional — a last-modified timestamp column, used for
     freshness display)
2. **Create a synced base** from that view (Airtable's view-sync feature).
   This is the base the map talks to.
3. **Create a Personal Access Token** at https://airtable.com/create/tokens:
   - Scope: `data.records:read` ONLY
   - Access: ONLY the synced base
   - This token is embedded in the public site bundle by design — its blast
     radius must be exactly "read the three fields already shown on the map."
4. **Note the sync interval**: Airtable view sync is not real-time (manual to
   ~hourly depending on plan). The map lags the source table by this interval.

See [SECURITY.md](../SECURITY.md) for the full security model.

## Environment Variables Required

Create a `.env` file in the `app/` directory with the following variables:

```env
# Airtable Configuration (synced base — never the source base)
VITE_AIRTABLE_BASE_ID=your_synced_base_id_here
VITE_AIRTABLE_TABLE_NAME=2026
VITE_AIRTABLE_PAT=your_read_only_pat_here
```

The same three values go into the GitHub repository secrets
(`VITE_AIRTABLE_BASE_ID`, `VITE_AIRTABLE_TABLE_NAME`, `VITE_AIRTABLE_PAT`)
used by the deploy workflow.

## Field Mappings

The application reads exactly these fields — and no others — from the synced
table:

| Application Field | Airtable Field Name | Description |
|------------------|-------------------|-------------|
| `camp_name` | `Camp Name` | The name of the camp |
| `placement_address` | `Matched Polygon` (preferred), else `Placement Address` | Canonical address if provided; otherwise parsed from the raw address |
| `original_address` | `Placement Address` | The raw address as entered, shown in the info panel |
| `bed_status` | `Status` | The BED status (color value) |
| `last_updated` | `Last Updated` (optional) | Last-modified timestamp, `null` if absent |

If the synced base is missing the optional columns, the app detects this and
retries without the field restriction — everything still works, but placement
quality depends entirely on how parseable the raw addresses are.

`Status` values map as: `orange` → registered, `purple` → consent policy,
`pink` / `hot pink` → BED talk, anything else → none.

**Do not add fields to the view, the synced base, or the code's transform
whitelist without a security review.**

## Supported Address Formats

### Street Addresses
- `"3:45 & C"` or `"C & 3:45"`
- `"5:30 & Esplanade"`
- `"2:00 & A"`

### Plaza Addresses
- `"3:00 Plaza"` (general plaza)
- `"3:00 Plaza Quarter A"` (specific quarter)
- `"Center Camp Plaza"`
- `"Center Camp Quarter C"`

### Special
- `"BRC Airport"`, `"4:30 & Airport"`
- Geographic plaza quarters: `"9:01 & B+"`, `"7:29 & G-"`

## Testing the Connection

1. Start the development server: `npm run dev`
2. Open the app in your browser — live Airtable is the default source
3. Check the console for any connection errors
4. Verify that camps are displaying on the map
5. Confirm fallback: block `api.airtable.com` in devtools and reload — the
   map should silently render from the bundled snapshot

## Troubleshooting

- **Connection failed**: Check your PAT and Base ID (must be the synced base)
- **No data showing**: Verify your table name; check the view sync has run
- **Stale data**: The synced base lags the source by the sync interval —
  trigger a manual sync in Airtable
- **Address parsing errors**: Ensure addresses match the supported formats

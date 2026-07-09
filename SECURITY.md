# Security Model

The BED Map displays exactly three pieces of information per camp: **camp
name**, **placement address**, and **B.E.D. program status**. The security
architecture is built so that nothing beyond those three fields can ever
reach the public — not through the deployed bundle, not through the committed
snapshot, and not through the Airtable token.

## Architecture: defense in depth

### Layer 1 — PII-free synced base (Airtable side)

The app never talks to the source Airtable table (which contains contact
information for camp organizers). Instead, the Airtable admin maintains:

1. A **locked view** on the source table exposing ONLY: `Camp Name`,
   `Placement Address`, `Status` — plus the optional non-PII columns
   `Matched Polygon` (canonical address) and `Last Updated` (timestamp).
2. A **synced base** created from that view (Airtable view-sync only carries
   visible fields, so PII physically cannot arrive in the synced base).
3. A **Personal Access Token** with the `data.records:read` scope ONLY,
   restricted to ONLY the synced base.

That PAT is deliberately embedded in the deployed JavaScript bundle so the
map can fetch live data. Anyone can extract it — and the worst they can do
with it is read the three fields already displayed on the map.

### Layer 2 — field whitelist (code side)

Even if the synced base ever grows extra fields, the code refuses to carry
them:

- The shared module `app/src/utils/airtableTransform.js` (used by both the
  browser client and the snapshot script, so the two can never drift)
  requests only the whitelisted fields from the API (`fields[]` parameters),
  so PII never transits the wire.
- Its `transformRecord` is a strict whitelist. **Never add a field to
  `PUBLIC_FIELDS` or `transformRecord` without a security review** —
  everything they output ends up in the public bundle and the committed
  snapshot.

## Data flow

- **Production default**: live fetch from the synced base on page load.
- **Fallback**: if the fetch fails (offline, rate-limited, token revoked),
  the app silently renders the bundled static snapshot
  (`app/src/data/camps-snapshot.json`), refreshed via `npm run update-data`.

## Rules

1. The `.env` file is never committed (see `.gitignore`); use `.env.example`
   as the template.
2. The PAT must only ever be read-only and scoped to the PII-free synced
   base — never the source base, never write scopes. This applies to local
   `.env` files AND the GitHub Actions repo secrets used at build time.
3. The committed snapshot must contain only whitelisted fields. If PII ever
   lands in the repo or the deployed site again: rotate the token, scrub git
   history (`git filter-repo`), and force-redeploy `gh-pages`.
4. Audit the token's scopes and the synced view's visible fields at the start
   of each season.

## Reporting

If you find a security issue (exposed credentials, PII in the repo or on the
deployed site), please contact the maintainers privately rather than opening
a public issue.

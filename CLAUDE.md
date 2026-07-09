# BED Map - Claude Code Instructions

Interactive Burning Man map system for tracking B.E.D. (Bureau of Erotic Discourse) program progress across theme camps in Black Rock City.

> **Note**: B.E.D. stands for "Bureau of Erotic Discourse" - a consent education program for Burning Man theme camps.

## Project Architecture

**Tech Stack**: React 19.1 + Vite 6.3 + Tailwind CSS 4.1
**Deployment**: GitHub Pages static hosting
**Data Layer**: Live fetch from a PII-free Airtable synced base, with bundled static JSON snapshot as automatic fallback

### Directory Structure

```
app/src/
├── components/           # 19 interactive React components
│   ├── MapView.jsx      # Main map container with zoom/pan
│   ├── BEDmapHeader.jsx # Theme-aware header
│   ├── Legend.jsx       # BED status legend with tooltips
│   ├── InfoPanel.jsx    # Block details with camp information
│   ├── SearchPanel.jsx  # Camp search with filtering
│   └── ...              # Other UI components
├── hooks/
│   ├── useMapData.js    # Data fetching (live-first, static fallback)
│   └── useUrlState.js   # URL state management
├── utils/
│   ├── dataLoader.js    # Static snapshot loader and source selection
│   ├── airtableClient.js # Airtable API client (PII-free synced base)
│   ├── blockUtils.js    # Block coloring and theme utilities
│   └── mockData.js      # Mock data generator for testing
└── data/
    └── camps-snapshot.json # Static fallback data (public fields only)

polygonizer/              # Python SVG polygon generation tool
└── polygonizer.py       # Generates precise block geometries from SVG
```

## Data Flow & Security

See [SECURITY.md](SECURITY.md) for the full security model.

### Production (Live-first, PII-free)
1. On page load, the app fetches live data from a **PII-free Airtable synced base** — a view-sync of the source table exposing ONLY Camp Name, Placement Address, and Status
2. The read-only PAT for that base is **embedded in the bundle by design**; the worst an extracted token can do is read the three fields already shown on the map
3. If the fetch fails (offline, rate-limited, token revoked), the app silently falls back to the bundled `camps-snapshot.json`

### Fallback Snapshot Updates (Local Only)
1. Maintainer creates local `.env` with Airtable credentials (NEVER committed)
2. Run `npm run update-data` to fetch latest from the synced base
3. Saves to `camps-snapshot.json` (whitelisted public fields only)
4. Commit snapshot and deploy

**PII Firewall**: `transformRecord` in `airtableClient.js` and `fetch-airtable-data.js` is a strict whitelist (camp name, address, status, timestamps). NEVER add fields without a security review — everything it outputs is public. The PAT must only ever be read-only and scoped solely to the synced base, never the source base.

## BED Progress Color System

The map colors blocks based on the highest B.E.D. program level achieved by camps in that block:

- **Gray (#9CA3AF)**: None - no program engagement
- **Orange (#FE8803)**: Registered - signed up for program
- **Purple (#9807AB)**: Consent Policy - policy implemented
- **Hot Pink (#FF1493)**: BED Talk - full program with presentation

## Key Features

- **Interactive Map**: Click/hover blocks with tooltips and visual feedback
- **Zoom/Pan Controls**: Mouse wheel zoom, drag to pan, keyboard shortcuts
- **Search**: Real-time camp search with highlighting
- **Shareable URLs**: URL state preserves map selections
- **Dual Themes**: Professional 2025 theme + vibrant 2024 theme
- **Geographic Plaza Naming**: Intuitive plaza quarter names (e.g., "5:59 & A+", "7:29 & G-")
- **Custom Landmarks**: Airport, Ranger HQ, Medical stations with custom styling
- **Performance Monitoring**: Real-time metrics dashboard (development mode)
- **Accessibility**: WCAG 2.1 AA compliant with keyboard navigation

## Development Commands

```bash
npm run dev           # Start dev server at http://localhost:5173
npm run build         # Build for production
npm run preview       # Preview production build
npm run deploy        # Deploy to GitHub Pages
npm run lint          # Run ESLint
npm run analyze       # Analyze bundle size
npm run update-data   # Fetch latest from Airtable (requires local .env)
```

## Data Update Workflow

Production fetches live data automatically. To refresh the static fallback snapshot:

1. Create `/app/.env` with your Airtable credentials (see `.env.example`)
2. Run `npm run update-data` to fetch and save latest data
3. Review changes to `camps-snapshot.json` (verify no PII — public fields only)
4. Commit the updated snapshot file
5. Deploy with `npm run deploy`

See [README-DATA-UPDATES.md](README-DATA-UPDATES.md) for detailed instructions.

## Address Parsing

The system parses multiple address formats:

- **Street blocks**: `3:45 & C` or `C & 3:45` → `polygon_C_3:45`
- **Geographic plaza quarters**: `9:01 & B+` → specific plaza quarter
- **Plazas**: `3:00 Plaza Quarter A`
- **Center Camp**: `Center Camp Quarter A`
- **Special**: `BRC Airport`, `4:30 & Airport`

Addresses are normalized and rounded to nearest valid block time (30-min intervals for A-E, 15-min for F-L).

## Performance Budget

- JavaScript: <500KB
- CSS: <100KB
- Total: <1MB (after gzip)
- LCP: <2.5s
- FCP: <1.8s

Use `npm run analyze` to check bundle size and get optimization recommendations.

## Testing

```bash
npm test              # Run unit tests
npm run test:e2e      # Run end-to-end tests
npm run test:coverage # Generate coverage report
```

Test files located in `/app/src/test/` with comprehensive coverage of components, hooks, utils, and integration.

## Code Quality Standards

- **JSDoc**: All components and hooks documented
- **PropTypes**: Runtime validation on key components
- **ARIA Labels**: Semantic accessibility labels
- **Keyboard Navigation**: Full keyboard support
- **Error Boundaries**: Comprehensive error handling
- **Performance**: React.memo on frequently re-rendering components

## Common Tasks

### Adding a New Component
1. Create component in `/app/src/components/`
2. Add PropTypes and JSDoc documentation
3. Add display name if using React.memo
4. Create corresponding test file in `/app/src/test/components/`

### Modifying Block Coloring
- Edit `/app/src/utils/blockUtils.js`
- Update color constants and logic
- Test with mock data using `?source=mock` URL parameter

### Updating Airtable Schema
- Modify field mappings in `/app/src/utils/airtableClient.js` (`transformRecord` function)
- Update `/scripts/fetch-airtable-data.js` to match (keep both whitelists identical)
- **Security review required** — these transforms are PII firewalls; never add contact fields (see SECURITY.md)
- Run `npm run update-data` to regenerate snapshot

### Debugging Performance
- Press ⚡ button in development mode to open performance dashboard
- Monitor Core Web Vitals, component render times, user interactions
- Use `npm run analyze` to identify bundle size issues

## Deployment

**Canonical path — CI**: every push to `main` triggers `.github/workflows/deploy.yml`, which builds with the Airtable credentials from the repo secrets and force-deploys a single commit to `gh-pages`. Prefer this path.

**Manual fallback**: `npm run deploy` builds locally and pushes to `gh-pages` (`--no-history`, so the branch never accumulates old bundles). Requires `app/.env` with the synced-base credentials — without it the deployed bundle can never fetch live data and silently serves the snapshot only.

- GitHub Pages serves from the `gh-pages` branch
- Base path configured as `/brc-bed-map/` in vite.config.js
- Access at: `https://{username}.github.io/brc-bed-map/`

## Polygon Generation

Block polygons are pre-generated using Python tool (not runtime):

1. Edit `/polygonizer/brc_base_clean.svg` for manual SVG adjustments
2. Run `python polygonizer/polygonizer.py` to generate precise geometries
3. Output: `/polygonizer/output/brc_polygons.svg` (256 optimized blocks)
4. Copy to `/app/public/merged_map_full.svg`

## Known Limitations

- Plaza quarters use geographic naming (e.g., "9:01 & B+") which may not match official placement guides
- Airport block uses custom styling with Nimue airplane silhouette
- Performance dashboard only appears in development mode
- Live data freshness is limited by Airtable's view-sync interval (the app reads a PII-free synced base, not the source table)

## Maintenance Notes

- Static fallback snapshot should be refreshed before major events (pre-Burn, mid-Burn, post-Burn) — on-playa users with poor connectivity will be served the fallback
- Audit the Airtable PAT scope and the synced view's visible fields at the start of each season
- Monitor bundle size with each deploy (`npm run analyze`)
- Review accessibility with screen reader testing periodically
- Update dependencies quarterly, test thoroughly before deploying

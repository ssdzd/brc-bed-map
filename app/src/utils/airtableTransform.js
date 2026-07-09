// Shared Airtable transform + fetch helpers.
//
// This module is imported by BOTH the browser client (airtableClient.js) and
// the snapshot script (scripts/fetch-airtable-data.js) so the two can never
// drift apart. It must stay Vite-free (no import.meta.env) and Node-safe.
//
// PII FIREWALL: PUBLIC_FIELDS and transformRecord are strict whitelists.
// Only camp name, address, and BED status may pass through — never contact
// info (names, emails, phones, pronouns, etc.), even if such fields appear
// in the source data. Everything this module outputs ends up in the public
// bundle and the committed snapshot. Do NOT add fields without a security
// review (see SECURITY.md).

const AIRTABLE_BASE_URL = 'https://api.airtable.com/v0';

// The only Airtable fields this app is allowed to request or store.
// 'Matched Polygon' and 'Last Updated' are optional non-PII columns the
// synced view may expose; fetchAllRecords degrades gracefully if it doesn't.
export const PUBLIC_FIELDS = ['Camp Name', 'Placement Address', 'Matched Polygon', 'Status', 'Last Updated'];

// Map Airtable status values to BED status
export const mapStatusToBedStatus = (airtableStatus) => {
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
export const roundToNearestBlockTime = (timeStr, street) => {
  const [hours, minutes] = timeStr.split(':').map(Number);

  // Inner streets have 30-minute blocks, outer streets 15-minute blocks
  let standardMinutes;
  if (['ESPLANADE', 'A', 'B', 'C', 'D', 'E'].includes(street.toUpperCase())) {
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

const STREET = '[A-L]|Esplanade';

// Add ":00" to hour-only times ("9" -> "9:00")
const toTime = (t) => (t.includes(':') ? t : `${t}:00`);

// Normalize a raw address to the canonical "time & STREET" form (or a plaza /
// Center Camp / Airport form) that the block-matching code understands.
// Returns '' when the address can't be recognized.
export const normalizeAddress = (address) => {
  if (!address || typeof address !== 'string') return '';

  let addr = address.trim();
  const lower = addr.toLowerCase();

  // Skip obviously invalid addresses
  if (lower.includes('null') ||
      lower.includes('don\'t know') ||
      lower.includes('unknown') ||
      addr === '') {
    return '';
  }

  // Airport - accept "BRC Airport", "4:30 & Airport", or just "Airport"
  if (lower.includes('airport')) {
    return 'BRC Airport';
  }

  // Center Camp mentions in any form ("6:15 & Center Camp", "10:45 & center camp")
  if (/center\s*camp/i.test(addr)) {
    return 'Center Camp';
  }

  // Strip noise words from raw user input:
  // "on 5:00 between E & F" -> "5:00 between E & F"; "4:30 Portal & E" -> "4:30 & E"
  addr = addr.replace(/^on\s+/i, '').replace(/\bportal\b/i, ' ').replace(/\s+/g, ' ').trim();

  // "5:00 between E & F" -> the block starts at the first street
  const betweenMatch = addr.match(new RegExp(`^(\\d{1,2}(?::\\d{2})?)\\s*between\\s*(${STREET})\\b`, 'i'));
  if (betweenMatch) {
    addr = `${betweenMatch[1]} & ${betweenMatch[2]}`;
  }

  // Missing-colon times before a separator: "645 & F" -> "6:45 & F", "315 & E" -> "3:15 & E"
  addr = addr.replace(/^(\d{1,2})(\d{2})(?=\s*(?:&|and|\/))/i, '$1:$2');

  // Geographic plaza quarter names (e.g. "9:01 & B+", "7:29 & G-") - already
  // specific, don't round
  const geographicQuarterMatch = addr.match(/^(\d{1,2}:\d{2})\s*(?:&|and)\s*([A-G])([+-])$/i);
  if (geographicQuarterMatch) {
    const [, time, street, direction] = geographicQuarterMatch;
    return `${time} & ${street.toUpperCase()}${direction}`;
  }

  // Plaza forms: "4:30 & B Plaza", "9 B Plaza" -> "H:MM RING Plaza"
  const plazaMatch = addr.match(/^(\d{1,2}(?::\d{2})?)\s*(?:&|and|\/)?\s*([BG])\s*Plaza$/i);
  if (plazaMatch) {
    return `${toTime(plazaMatch[1])} ${plazaMatch[2].toUpperCase()} Plaza`;
  }

  // "time & street" (preferred), tolerating "and", "/", or no separator:
  // "3:45 & C", "7:15/F", "8:45G"
  const timeStreetMatch = addr.match(new RegExp(`^(\\d{1,2}:\\d{2})\\s*(?:&|and|\\/)?\\s*(${STREET})$`, 'i'));
  if (timeStreetMatch) {
    const [, time, street] = timeStreetMatch;
    return `${roundToNearestBlockTime(time, street)} & ${street.toUpperCase()}`;
  }

  // "street & time" (hour-only allowed): "C & 3:45", "Esplanade and 8"
  const streetTimeMatch = addr.match(new RegExp(`^(${STREET})\\s*(?:&|and|\\/)\\s*(\\d{1,2}(?::\\d{2})?)$`, 'i'));
  if (streetTimeMatch) {
    const [, street, time] = streetTimeMatch;
    return `${roundToNearestBlockTime(toTime(time), street)} & ${street.toUpperCase()}`;
  }

  // "street space time": "F 2:30"
  const streetSpaceTimeMatch = addr.match(new RegExp(`^(${STREET})\\s+(\\d{1,2}:\\d{2})$`, 'i'));
  if (streetSpaceTimeMatch) {
    const [, street, time] = streetSpaceTimeMatch;
    return `${roundToNearestBlockTime(time, street)} & ${street.toUpperCase()}`;
  }

  // Hour-only "time & street": "3&J", "3 and E", "4 and B"
  const hourStreetMatch = addr.match(new RegExp(`^(\\d{1,2})\\s*(?:&|and|\\/)\\s*(${STREET})$`, 'i'));
  if (hourStreetMatch) {
    const [, hour, street] = hourStreetMatch;
    return `${roundToNearestBlockTime(`${hour}:00`, street)} & ${street.toUpperCase()}`;
  }

  // Return empty string for unrecognized formats
  return '';
};

// Transform an Airtable record to the public camp shape.
//
// PII FIREWALL: strict whitelist - see the module header.
export const transformRecord = (record) => {
  const fields = record.fields;

  // Raw user-entered address, shown in the info panel
  const originalAddress = fields['Placement Address'] || '';

  // Prefer the canonical matched address when the synced view provides it:
  // upstream matching encodes human corrections (e.g. "4:30 & E" placed at
  // "2:30 & D") that no parser can reproduce. Fall back to parsing the raw
  // address when there is no matched value or it doesn't normalize.
  let matched = fields['Matched Polygon'] || '';
  if (typeof matched === 'object' && matched !== null && matched.value) {
    matched = matched.value;
  }

  return {
    id: record.id,
    camp_name: fields['Camp Name'] || '',
    placement_address: normalizeAddress(matched) || normalizeAddress(originalAddress),
    original_address: originalAddress,
    bed_status: mapStatusToBedStatus(fields['Status']),
    last_updated: fields['Last Updated'] || null,
    created_at: record.createdTime || null
  };
};

// Fetch all records from the configured table, following pagination.
//
// - Requests only PUBLIC_FIELDS so PII never transits the wire. If the base
//   lacks one of the optional columns Airtable answers 422; we retry once
//   without the field restriction - transformRecord still whitelists what
//   gets stored, so this only widens the wire payload, never the output.
// - Each page request is bounded by timeoutMs so a degraded connection
//   (e.g. on-playa) fails fast into the caller's static-snapshot fallback.
export const fetchAllRecords = async ({ baseId, tableName, pat }, { timeoutMs = 6000 } = {}) => {
  const url = `${AIRTABLE_BASE_URL}/${baseId}/${encodeURIComponent(tableName)}`;
  const headers = {
    'Authorization': `Bearer ${pat}`,
    'Content-Type': 'application/json'
  };

  let allRecords = [];
  let offset = null;
  let restrictFields = true;

  do {
    const params = new URLSearchParams();
    if (restrictFields) {
      PUBLIC_FIELDS.forEach(field => params.append('fields[]', field));
    }
    if (offset) params.append('offset', offset);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetch(`${url}?${params}`, { headers, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }

    if (response.status === 422 && restrictFields) {
      restrictFields = false;
      continue;
    }

    if (!response.ok) {
      throw new Error(`Airtable API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    allRecords = allRecords.concat(data.records || []);
    offset = data.offset;

  } while (offset);

  return allRecords;
};

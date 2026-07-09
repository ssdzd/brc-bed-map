// Airtable API client for B.E.D. Map data
// Handles authentication, data fetching, and response transformation
//
// SECURITY MODEL: This client runs in the browser against a PII-free synced
// base (a view-sync of the source table exposing ONLY Camp Name, Placement
// Address, and Status). The PAT baked into the bundle must be read-only and
// scoped to that synced base alone — never the source base. See SECURITY.md.
//
// The transform/whitelist logic lives in airtableTransform.js, shared with
// scripts/fetch-airtable-data.js so the two PII firewalls cannot drift.

import { PUBLIC_FIELDS, transformRecord, fetchAllRecords } from './airtableTransform.js';

export { PUBLIC_FIELDS };

// Airtable configuration from environment variables
const AIRTABLE_CONFIG = {
  baseId: import.meta.env.VITE_AIRTABLE_BASE_ID,
  tableName: import.meta.env.VITE_AIRTABLE_TABLE_NAME || '2026',
  pat: import.meta.env.VITE_AIRTABLE_PAT
};

// Validate configuration
const validateConfig = () => {
  const missing = [];
  if (!AIRTABLE_CONFIG.baseId) missing.push('VITE_AIRTABLE_BASE_ID');
  if (!AIRTABLE_CONFIG.pat) missing.push('VITE_AIRTABLE_PAT');
  
  if (missing.length > 0) {
    throw new Error(`Missing Airtable configuration: ${missing.join(', ')}`);
  }
};

// Fetch all camps from Airtable. Each page request is bounded by a short
// timeout so degraded connections fail fast into the static-snapshot fallback.
export const fetchCamps = async () => {
  validateConfig();
  const records = await fetchAllRecords(AIRTABLE_CONFIG, { timeoutMs: 6000 });
  return records.map(transformRecord);
};

// Get valid placement addresses from our polygon system
export const getValidAddresses = () => {
  const addresses = [];
  
  // Street addresses
  const streets = ['Esplanade', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];
  const times = [];
  
  // Generate times from 2:00 to 10:00 with appropriate intervals
  for (let hour = 2; hour <= 10; hour++) {
    times.push(`${hour}:00`);
    if (hour <= 9) {
      times.push(`${hour}:30`);
      // Outer streets (F-L) also have :15 and :45
      times.push(`${hour}:15`);
      times.push(`${hour}:45`);
    }
  }
  
  streets.forEach(street => {
    // Filter times based on street type
    let validTimes;
    if (['Esplanade', 'A', 'B', 'C', 'D', 'E'].includes(street)) {
      // Inner streets: only :00 and :30
      validTimes = times.filter(time => time.endsWith(':00') || time.endsWith(':30'));
    } else {
      // Outer streets: all intervals
      validTimes = times;
    }
    
    validTimes.forEach(time => {
      addresses.push(`${time} & ${street}`);
    });
  });
  
  // Plaza addresses
  const plazaTimes = ['3:00', '4:30', '6:00', '7:30', '9:00'];
  const quarters = ['A', 'B', 'C', 'D'];
  
  plazaTimes.forEach(time => {
    // General plaza addresses
    addresses.push(`${time} Plaza`);
    
    // Specific quarter addresses
    quarters.forEach(quarter => {
      addresses.push(`${time} Plaza Quarter ${quarter}`);
    });
  });
  
  // Center Camp addresses
  addresses.push('Center Camp Plaza');
  quarters.forEach(quarter => {
    addresses.push(`Center Camp Quarter ${quarter}`);
  });
  
  // Geographic plaza quarter names
  const geographicQuarters = [
    '5:59 & A+', '5:59 & A-', '6:01 & A-', '6:01 & A+',
    '5:59 & G+', '5:59 & G-', '6:01 & G-', '6:01 & G+',
    '3:01 & B+', '2:59 & B+', '2:59 & B-', '3:01 & B-',
    '3:01 & G+', '2:59 & G+', '2:59 & G-', '3:01 & G-',
    '8:59 & B-', '9:01 & B-', '9:01 & B+', '8:59 & B+',
    '8:59 & G-', '9:01 & G-', '9:01 & G+', '8:59 & G+',
    '7:29 & B+', '7:29 & B-', '7:31 & B-', '7:31 & B+',
    '7:29 & G+', '7:29 & G-', '7:31 & G-', '7:31 & G+',
    '4:31 & B+', '4:29 & B+', '4:29 & B-', '4:31 & B-',
    '4:31 & G+', '4:29 & G+', '4:29 & G-', '4:31 & G-'
  ];
  
  addresses.push(...geographicQuarters);
  
  return addresses.sort();
};

// Validate placement address format
export const isValidAddress = (address) => {
  if (!address || typeof address !== 'string') return false;
  
  // Check for Airport addresses
  if (address.trim().toLowerCase().includes('airport')) return true;
  
  // Check for time & street addresses (e.g., "3:45 & C" or "9 & C")
  const timeStreetPattern = /^(\d{1,2}(?::[0-5]\d)?)\s*&\s*(Esplanade|[A-L])$/i;
  if (timeStreetPattern.test(address.trim())) return true;
  
  // Check for street & time addresses (e.g., "C & 3:45" or "C & 9") - also valid
  const streetTimePattern = /^(Esplanade|[A-L])\s*&\s*(\d{1,2}(?::[0-5]\d)?)$/i;
  if (streetTimePattern.test(address.trim())) return true;
  
  // Check for geographic plaza quarter names (e.g., "9:01 & B+", "7:29 & G-")
  const geographicQuarterPattern = /^(\d{1,2}:[0-5]\d)\s*&\s*([A-G])([+-])$/i;
  if (geographicQuarterPattern.test(address.trim())) return true;
  
  // Check for plaza addresses (e.g., "3:00 Plaza", "3:00 Plaza Quarter A")
  const plazaPattern = /^(\d{1,2}:\d{2})\s*Plaza(?:\s*Quarter\s*([A-D]))?$/i;
  if (plazaPattern.test(address.trim())) return true;
  
  return false;
};

// Parse placement address to extract street and time
export const parseAddress = (address) => {
  if (!isValidAddress(address)) return null;
  
  // Handle Airport addresses
  if (address.trim().toLowerCase().includes('airport')) {
    return {
      street: 'BRC Airport',
      time: null,
      blockId: 'nimue-artist-credit',
      type: 'airport'
    };
  }
  
  // Parse geographic plaza quarter names (e.g., "9:01 & B+", "7:29 & G-")
  const geographicQuarterMatch = address.trim().match(/^(\d{1,2}:[0-5]\d)\s*&\s*([A-G])([+-])$/i);
  if (geographicQuarterMatch) {
    const [_, time, street, direction] = geographicQuarterMatch;
    const geographicName = `${time} & ${street}${direction}`;
    
    // Find the corresponding block ID from the PLAZA_QUARTER_MAPPING
    // We need to import this function from blockUtils.js
    return {
      street: 'Geographic Plaza Quarter',
      time: time,
      geographicName: geographicName,
      blockId: null, // Will be resolved by getBlockIdFromGeographicName
      type: 'geographic_plaza'
    };
  }
  
  // Parse time & street addresses (e.g., "3:45 & C" or "9 & C")
  const timeStreetMatch = address.trim().match(/^(\d{1,2}(?::[0-5]\d)?)\s*&\s*(Esplanade|[A-L])$/i);
  if (timeStreetMatch) {
    // Normalize time format (add :00 if missing)
    const normalizedTime = timeStreetMatch[1].includes(':') ? timeStreetMatch[1] : `${timeStreetMatch[1]}:00`;
    // Normalize street case for block ID
    const normalizedStreet = timeStreetMatch[2].charAt(0).toUpperCase() + timeStreetMatch[2].slice(1).toLowerCase();
    return {
      street: normalizedStreet,
      time: normalizedTime,
      blockId: `polygon_${normalizedStreet}_${normalizedTime}`,
      type: 'street'
    };
  }
  
  // Parse street & time addresses (e.g., "C & 3:45" or "C & 9") 
  const streetTimeMatch = address.trim().match(/^(Esplanade|[A-L])\s*&\s*(\d{1,2}(?::[0-5]\d)?)$/i);
  if (streetTimeMatch) {
    // Normalize time format (add :00 if missing)
    const normalizedTime = streetTimeMatch[2].includes(':') ? streetTimeMatch[2] : `${streetTimeMatch[2]}:00`;
    // Normalize street case for block ID
    const normalizedStreet = streetTimeMatch[1].charAt(0).toUpperCase() + streetTimeMatch[1].slice(1).toLowerCase();
    return {
      street: normalizedStreet,
      time: normalizedTime,
      blockId: `polygon_${normalizedStreet}_${normalizedTime}`,
      type: 'street'
    };
  }
  
  // Parse plaza addresses (with optional quarter and ring designation)
  const plazaMatch = address.trim().match(/^(\d{1,2}:\d{2})\s*([BG])?\s*Plaza(?:\s*Quarter\s*([A-D]))?$/i);
  if (plazaMatch) {
    const time = plazaMatch[1];
    const ring = plazaMatch[2] || 'B'; // Default to B ring if not specified
    const quarter = plazaMatch[3] || null;
    
    // Generate appropriate block ID based on whether quarter is specified
    let blockId;
    if (quarter) {
      blockId = `plaza_${time}_${ring}_Quarter_${quarter}`;
    } else {
      // For general plaza addresses, we'll match any quarter in that plaza
      blockId = `plaza_${time}_${ring}`;
    }
    
    return {
      street: 'Plaza',
      time: time,
      ring: ring,
      quarter: quarter,
      blockId: blockId,
      type: 'plaza'
    };
  }
  
  // Parse Center Camp addresses
  const centerCampMatch = address.trim().match(/^Center\s*Camp(?:\s*Quarter\s*([A-D]))?$/i);
  if (centerCampMatch) {
    const quarter = centerCampMatch[1] || null;
    
    let blockId;
    if (quarter) {
      blockId = `plaza_Center_Camp_Quarter_${quarter}`;
    } else {
      blockId = `plaza_Center_Camp`;
    }
    
    return {
      street: 'Center Camp',
      time: null,
      ring: null,
      quarter: quarter,
      blockId: blockId,
      type: 'center_camp'
    };
  }
  
  return null;
};


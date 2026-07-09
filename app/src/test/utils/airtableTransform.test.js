import { describe, it, expect } from 'vitest'
import {
  PUBLIC_FIELDS,
  mapStatusToBedStatus,
  normalizeAddress,
  transformRecord
} from '../../utils/airtableTransform'

describe('airtableTransform', () => {
  describe('PII firewall (transformRecord)', () => {
    const WHITELISTED_KEYS = [
      'id',
      'camp_name',
      'placement_address',
      'original_address',
      'bed_status',
      'last_updated',
      'created_at'
    ]

    it('never outputs anything beyond the whitelisted keys, even when the record contains PII fields', () => {
      const recordWithPii = {
        id: 'rec123',
        createdTime: '2026-01-01T00:00:00.000Z',
        fields: {
          'Camp Name': 'Test Camp',
          'Placement Address': '3:00 & C',
          'Status': 'pink',
          // PII-shaped fields that must NEVER pass through:
          'Email': 'someone@example.com',
          'Phone Number': '555-123-4567',
          'Preferred Name': 'Jane Doe',
          'Full Name': 'Jane Q. Doe',
          'Contact Name': 'Jane',
          'Pronouns': 'she/her',
          'Buddy Name': 'John Smith',
          'Notes': 'private notes',
          'Number of Campers': 25,
          'Do you want a BED Buddy?': 'Yes'
        }
      }

      const out = transformRecord(recordWithPii)

      expect(Object.keys(out).sort()).toEqual([...WHITELISTED_KEYS].sort())
      const serialized = JSON.stringify(out)
      expect(serialized).not.toContain('someone@example.com')
      expect(serialized).not.toContain('555-123-4567')
      expect(serialized).not.toContain('Jane')
      expect(serialized).not.toContain('she/her')
      expect(serialized).not.toContain('John Smith')
      expect(serialized).not.toContain('private notes')
    })

    it('keeps PUBLIC_FIELDS free of PII field names', () => {
      const piiFieldNames = [
        'Email', 'Phone Number', 'Preferred Name', 'Full Name', 'Contact Name',
        'Pronouns', 'Buddy Name', 'Notes', 'Number of Campers'
      ]
      piiFieldNames.forEach(field => {
        expect(PUBLIC_FIELDS).not.toContain(field)
      })
    })

    it('prefers the Matched Polygon canonical address over the raw address', () => {
      const record = {
        id: 'rec1',
        createdTime: null,
        fields: {
          'Camp Name': 'X',
          'Placement Address': '4:30 & E', // human-corrected upstream:
          'Matched Polygon': '2:30 & D',   // the matcher knows better
          'Status': 'orange'
        }
      }
      const out = transformRecord(record)
      expect(out.placement_address).toBe('2:30 & D')
      expect(out.original_address).toBe('4:30 & E')
    })

    it('handles Matched Polygon nested object shape and falls back to the raw address', () => {
      const nested = transformRecord({
        id: 'rec2',
        fields: { 'Camp Name': 'X', 'Placement Address': '9:00 & B', 'Matched Polygon': { value: '9:00 & B' }, 'Status': 'purple' }
      })
      expect(nested.placement_address).toBe('9:00 & B')

      const fallback = transformRecord({
        id: 'rec3',
        fields: { 'Camp Name': 'X', 'Placement Address': '5:00 & C', 'Matched Polygon': 'complete gibberish', 'Status': 'purple' }
      })
      expect(fallback.placement_address).toBe('5:00 & C')
    })

    it('maps status colors to bed status', () => {
      expect(mapStatusToBedStatus('orange')).toBe('registered')
      expect(mapStatusToBedStatus('purple')).toBe('consent_policy')
      expect(mapStatusToBedStatus('pink')).toBe('bed_talk')
      expect(mapStatusToBedStatus('Hot Pink')).toBe('bed_talk')
      expect(mapStatusToBedStatus('gray')).toBe('none')
      expect(mapStatusToBedStatus(undefined)).toBe('none')
      expect(mapStatusToBedStatus('anything else')).toBe('none')
    })
  })

  describe('normalizeAddress: canonical formats', () => {
    it.each([
      ['3:45 & C', '3:30 & C'],
      ['C & 3:45', '3:30 & C'],
      ['F 2:30', '2:30 & F'],
      ['3&J', '3:00 & J'],
      ['9:01 & B+', '9:01 & B+'],
      ['7:29 & G-', '7:29 & G-'],
      ['BRC Airport', 'BRC Airport'],
      ['4:30 & Airport', 'BRC Airport']
    ])('normalizes %s -> %s', (input, expected) => {
      expect(normalizeAddress(input)).toBe(expected)
    })

    it.each([
      [null], [undefined], [''], ['unknown'], ["don't know"], ['null island']
    ])('rejects invalid input %s', (input) => {
      expect(normalizeAddress(input)).toBe('')
    })
  })

  describe('normalizeAddress: raw user-entered corpus (2025 season regressions)', () => {
    // Every one of these real addresses was lost (normalized to '') before
    // the parser was widened. None of them may regress to ''.
    it.each([
      ['3 and E', '3:00 & E'],
      ['4 and B', '4:00 & B'],
      ['8 and E', '8:00 & E'],
      ['Esplanade and 8', '8:00 & ESPLANADE'],
      ['645 & F', '6:45 & F'],
      ['315 & E', '3:00 & E'], // E is a 30-min street: 3:15 rounds to 3:00
      ['7:15/F', '7:15 & F'],
      ['8:45G', '8:45 & G'],
      ['4:30 & B Plaza', '4:30 B Plaza'],
      ['9 B Plaza', '9:00 B Plaza'],
      ['4:30 Portal & E', '4:30 & E'],
      ['on 5:00 between E & F', '5:00 & E'],
      ['10:45 & center camp ', 'Center Camp'],
      ['6:15 & Center Camp', 'Center Camp']
    ])('parses raw address %s -> %s', (input, expected) => {
      expect(normalizeAddress(input)).toBe(expected)
    })
  })
})

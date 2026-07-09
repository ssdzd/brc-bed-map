import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useMapData } from '../../hooks/useMapData'

// Mock the utility modules
vi.mock('../../utils/mockData', () => ({
  generateMockData: vi.fn(() => [
    { id: 1, camp_name: 'Test Camp 1', placement_address: '3:00 & A', bed_status: 'registered' },
    { id: 2, camp_name: 'Test Camp 2', placement_address: '4:30 & B', bed_status: 'bed_talk' }
  ]),
  validateDistributions: vi.fn(() => ({ valid: true, issues: [] }))
}))

vi.mock('../../utils/airtableClient', () => ({
  fetchCamps: vi.fn(),
  parseAddress: vi.fn()
}))

vi.mock('../../utils/dataLoader', () => ({
  getDataSource: vi.fn(() => 'airtable'),
  loadStaticData: vi.fn(async () => ({
    camps: [
      { id: 's1', camp_name: 'Snapshot Camp', placement_address: '6:00 & C', bed_status: 'bed_talk' }
    ],
    metadata: { generatedAt: '2026-01-01T00:00:00.000Z', source: 'airtable', totalCamps: 1 },
    source: 'static'
  }))
}))

describe('useMapData', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('mock data source', () => {
    it('should load mock data successfully', async () => {
      const { result } = renderHook(() => useMapData('mock'))

      await waitFor(() => {
        expect(result.current.loading).toBe(false)
      })

      expect(result.current.camps).toHaveLength(2)
      expect(result.current.camps[0].camp_name).toBe('Test Camp 1')
      expect(result.current.error).toBe(null)
      expect(result.current.dataMetadata).toBeDefined()
      expect(result.current.dataMetadata.source).toBe('mock')
      expect(result.current.dataMetadata.totalCamps).toBe(2)
    })

    it('should handle mock data generation errors', async () => {
      const { generateMockData } = await import('../../utils/mockData')
      // Once, so the throwing implementation doesn't leak into later tests
      generateMockData.mockImplementationOnce(() => {
        throw new Error('Mock generation failed')
      })

      const { result } = renderHook(() => useMapData('mock'))

      await waitFor(() => {
        expect(result.current.loading).toBe(false)
      })

      expect(result.current.error).toBe('Failed to generate mock data')
      expect(result.current.camps).toEqual([])
    })
  })

  describe('airtable data source (live-first)', () => {
    it('should load airtable data successfully', async () => {
      const { fetchCamps, parseAddress } = await import('../../utils/airtableClient')

      fetchCamps.mockResolvedValue([
        { id: 1, camp_name: 'Real Camp 1', placement_address: '5:00 & C', bed_status: 'consent_policy' },
        { id: 2, camp_name: 'Real Camp 2', placement_address: '6:30 & D', bed_status: 'bed_talk' }
      ])
      parseAddress.mockReturnValue({ street: 'C', hour: 5, minute: 0 })

      const { result } = renderHook(() => useMapData('airtable'))

      await waitFor(() => {
        expect(result.current.loading).toBe(false)
      })

      expect(result.current.camps).toHaveLength(2)
      expect(result.current.camps[0].camp_name).toBe('Real Camp 1')
      expect(result.current.error).toBe(null)
      expect(result.current.dataMetadata.source).toBe('airtable')
    })

    it('should fall back to the static snapshot when the live fetch fails', async () => {
      const { fetchCamps } = await import('../../utils/airtableClient')
      const { loadStaticData } = await import('../../utils/dataLoader')

      fetchCamps.mockRejectedValue(new Error('API Error'))

      const { result } = renderHook(() => useMapData('airtable'))

      await waitFor(() => {
        expect(result.current.loading).toBe(false)
      })

      expect(fetchCamps).toHaveBeenCalled()
      expect(loadStaticData).toHaveBeenCalled()
      expect(result.current.camps).toHaveLength(1)
      expect(result.current.camps[0].camp_name).toBe('Snapshot Camp')
      // The fallback is silent: no user-facing error state...
      expect(result.current.error).toBe(null)
      // ...and the metadata reflects the ACTIVE source, not the snapshot's origin
      expect(result.current.dataMetadata.source).toBe('static')
    })

    it('should fall back to the static snapshot when config is missing (fetchCamps throws synchronously)', async () => {
      const { fetchCamps } = await import('../../utils/airtableClient')

      fetchCamps.mockImplementation(() => {
        throw new Error('Missing Airtable configuration: VITE_AIRTABLE_PAT')
      })

      const { result } = renderHook(() => useMapData('airtable'))

      await waitFor(() => {
        expect(result.current.loading).toBe(false)
      })

      expect(result.current.camps).toHaveLength(1)
      expect(result.current.dataMetadata.source).toBe('static')
    })

    it('should filter out camps with invalid addresses', async () => {
      const { fetchCamps, parseAddress } = await import('../../utils/airtableClient')

      fetchCamps.mockResolvedValue([
        { id: 1, camp_name: 'Valid Camp', placement_address: '5:00 & C', bed_status: 'registered' },
        { id: 2, camp_name: 'Invalid Camp', placement_address: '', bed_status: 'registered' },
        { id: 3, camp_name: 'Unparseable Camp', placement_address: 'Invalid Format', bed_status: 'registered' }
      ])
      parseAddress.mockImplementation((address) => {
        if (address === '5:00 & C') return { street: 'C', hour: 5, minute: 0 }
        return null
      })

      const { result } = renderHook(() => useMapData('airtable'))

      await waitFor(() => {
        expect(result.current.loading).toBe(false)
      })

      expect(result.current.camps).toHaveLength(1)
      expect(result.current.camps[0].camp_name).toBe('Valid Camp')
    })
  })

  describe('static data source', () => {
    it('should load the snapshot and stamp source as static', async () => {
      const { result } = renderHook(() => useMapData('static'))

      await waitFor(() => {
        expect(result.current.loading).toBe(false)
      })

      expect(result.current.camps).toHaveLength(1)
      expect(result.current.dataMetadata.source).toBe('static')
      expect(result.current.dataMetadata.generatedAt).toBe('2026-01-01T00:00:00.000Z')
    })
  })

  describe('refresh functionality', () => {
    it('should refresh mock data', async () => {
      const { result } = renderHook(() => useMapData('mock'))

      await waitFor(() => {
        expect(result.current.loading).toBe(false)
      })

      result.current.refresh()

      await waitFor(() => {
        expect(result.current.loading).toBe(false)
      })

      expect(result.current.camps).toHaveLength(2)
    })

    it('should refresh airtable data', async () => {
      const { fetchCamps, parseAddress } = await import('../../utils/airtableClient')

      fetchCamps.mockResolvedValue([
        { id: 1, camp_name: 'Refreshed Camp', placement_address: '7:00 & E', bed_status: 'bed_talk' }
      ])
      parseAddress.mockReturnValue({ street: 'E', hour: 7, minute: 0 })

      const { result } = renderHook(() => useMapData('airtable'))

      await waitFor(() => {
        expect(result.current.loading).toBe(false)
      })

      result.current.refresh()

      await waitFor(() => {
        expect(result.current.loading).toBe(false)
      })

      expect(result.current.camps).toHaveLength(1)
      expect(result.current.camps[0].camp_name).toBe('Refreshed Camp')
    })
  })
})

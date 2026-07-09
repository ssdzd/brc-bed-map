import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, renderHook } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useMapData } from '../../hooks/useMapData'
import { getBlockColor, campInBlock } from '../../utils/blockUtils'

// Mock the App component to test data flow
const TestMapApp = ({ dataSource = 'mock' }) => {
  const { camps, loading, error, refresh } = useMapData(dataSource)

  if (loading) return <div>Loading...</div>
  if (error) return <div>Error: {error}</div>

  return (
    <div>
      <div data-testid="camp-count">{camps.length}</div>
      <button onClick={refresh}>Refresh</button>
      <div data-testid="camp-list">
        {camps.map(camp => (
          <div key={camp.id} data-testid={`camp-${camp.id}`}>
            <span>{camp.camp_name}</span>
            <span>{camp.placement_address}</span>
            <span>{camp.bed_status}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

// Mock the utility modules
vi.mock('../../utils/mockData', () => ({
  generateMockData: vi.fn(() => [
    { id: 1, camp_name: 'Integration Camp 1', placement_address: '3:00 & A', bed_status: 'registered' },
    { id: 2, camp_name: 'Integration Camp 2', placement_address: '4:30 & B', bed_status: 'bed_talk' },
    { id: 3, camp_name: 'Integration Camp 3', placement_address: '6:00 & C', bed_status: 'consent_policy' }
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

describe('Map Data Flow Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('should integrate hook data with map rendering', async () => {
    render(<TestMapApp dataSource="mock" />)

    await waitFor(() => {
      expect(screen.getByTestId('camp-count')).toHaveTextContent('3')
    })

    expect(screen.getByText('Integration Camp 1')).toBeInTheDocument()
    expect(screen.getByText('Integration Camp 2')).toBeInTheDocument()
    expect(screen.getByText('Integration Camp 3')).toBeInTheDocument()
  })

  it('should handle data refresh in integrated components', async () => {
    const user = userEvent.setup()

    render(<TestMapApp dataSource="mock" />)

    await waitFor(() => {
      expect(screen.getByTestId('camp-count')).toHaveTextContent('3')
    })

    const refreshButton = screen.getByText('Refresh')
    await user.click(refreshButton)

    await waitFor(() => {
      expect(screen.getByTestId('camp-count')).toHaveTextContent('3')
    })
  })

  it('should integrate block coloring with camp data', () => {
    const mockCamps = [
      { id: 1, camp_name: 'Test Camp', placement_address: 'A & 3:00', bed_status: 'bed_talk' },
      { id: 2, camp_name: 'Another Camp', placement_address: 'B & 4:30', bed_status: 'registered' }
    ]

    // Test that camps are correctly matched to blocks
    expect(campInBlock('A & 3:00', 'polygon_A_3:00')).toBe(true)
    expect(campInBlock('B & 4:30', 'polygon_B_4:30')).toBe(true)
    expect(campInBlock('A & 3:00', 'polygon_B_4:30')).toBe(false)

    // Test that block colors reflect highest status
    const blockAColor = getBlockColor('polygon_A_3:00', mockCamps, '2024')
    const blockBColor = getBlockColor('polygon_B_4:30', mockCamps, '2024')
    const emptyBlockColor = getBlockColor('polygon_Z_12:00', mockCamps, '2024')

    expect(blockAColor).toBe('#FF1493') // bed_talk color
    expect(blockBColor).toBe('#FE8803') // registered color
    expect(emptyBlockColor).toBe('#F8F9FA') // none color
  })

  it('should handle error states in data flow', async () => {
    const { generateMockData } = await import('../../utils/mockData')
    // Once, so the throwing implementation doesn't leak into later tests
    generateMockData.mockImplementationOnce(() => {
      throw new Error('Data generation failed')
    })

    render(<TestMapApp dataSource="mock" />)

    await waitFor(() => {
      expect(screen.getByText(/Error:/)).toBeInTheDocument()
    })
  })

  it('should fall back to the static snapshot when the live fetch fails', async () => {
    const { fetchCamps } = await import('../../utils/airtableClient')

    fetchCamps.mockRejectedValue(new Error('Connection failed'))

    render(<TestMapApp dataSource="airtable" />)

    await waitFor(() => {
      expect(screen.getByTestId('camp-count')).toHaveTextContent('1')
    })

    // Should show the bundled snapshot when airtable fails, with no error UI
    expect(screen.getByText('Snapshot Camp')).toBeInTheDocument()
    expect(screen.queryByText(/Error:/)).not.toBeInTheDocument()
  })

  it('should maintain data consistency across components', async () => {
    const { result: hookResult } = renderHook(() => useMapData('mock'))

    await waitFor(() => {
      expect(hookResult.current.loading).toBe(false)
    })

    const camps = hookResult.current.camps
    expect(camps.length).toBeGreaterThan(0)

    // Every mock camp address ("time & STREET") must land in its own block
    camps.forEach(camp => {
      const [time, street] = camp.placement_address.split(' & ')
      const blockId = `polygon_${street}_${time}`
      expect(campInBlock(camp.placement_address, blockId)).toBe(true)
    })
  })
})

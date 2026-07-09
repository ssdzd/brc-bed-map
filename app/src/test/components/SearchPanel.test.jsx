import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SearchPanel from '../../components/SearchPanel'

describe('SearchPanel', () => {
  const mockCamps = [
    { id: 1, camp_name: 'Test Camp Alpha', placement_address: '3:00 & A', bed_status: 'registered' },
    { id: 2, camp_name: 'Beta Camp', placement_address: '4:30 & B', bed_status: 'bed_talk' },
    { id: 3, camp_name: 'Gamma Center', placement_address: '6:00 & C', bed_status: 'consent_policy' }
  ]

  const defaultProps = {
    camps: mockCamps,
    onCampSelect: vi.fn(),
    theme: '2024',
    isVisible: true,
    onToggle: vi.fn(),
    // In the app MapView owns this state and converges it to 'all' via
    // onFilterChange; standalone we pass the converged value directly
    currentFilter: { statusFilter: 'all', filteredCamps: [] }
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('should render the search input when visible', () => {
    render(<SearchPanel {...defaultProps} />)

    expect(screen.getByPlaceholderText(/search camps/i)).toBeInTheDocument()
  })

  it('should list all camps under the default "All Camps" filter', async () => {
    render(<SearchPanel {...defaultProps} />)

    await waitFor(() => {
      expect(screen.getByText('Test Camp Alpha')).toBeInTheDocument()
    })
    expect(screen.getByText('Beta Camp')).toBeInTheDocument()
    expect(screen.getByText('Gamma Center')).toBeInTheDocument()
  })

  it('should filter camps by name as the user types', async () => {
    const user = userEvent.setup()
    render(<SearchPanel {...defaultProps} />)

    const searchInput = screen.getByPlaceholderText(/search camps/i)
    await user.type(searchInput, 'Alpha')

    await waitFor(() => {
      expect(screen.getByText('Test Camp Alpha')).toBeInTheDocument()
      expect(screen.queryByText('Beta Camp')).not.toBeInTheDocument()
      expect(screen.queryByText('Gamma Center')).not.toBeInTheDocument()
    })
  })

  it('should be case-insensitive', async () => {
    const user = userEvent.setup()
    render(<SearchPanel {...defaultProps} />)

    const searchInput = screen.getByPlaceholderText(/search camps/i)
    await user.type(searchInput, 'BETA')

    await waitFor(() => {
      expect(screen.getByText('Beta Camp')).toBeInTheDocument()
      expect(screen.queryByText('Test Camp Alpha')).not.toBeInTheDocument()
    })
  })

  it('should match on placement address', async () => {
    const user = userEvent.setup()
    render(<SearchPanel {...defaultProps} />)

    const searchInput = screen.getByPlaceholderText(/search camps/i)
    await user.type(searchInput, '4:30')

    await waitFor(() => {
      expect(screen.getByText('Beta Camp')).toBeInTheDocument()
      expect(screen.queryByText('Test Camp Alpha')).not.toBeInTheDocument()
    })
  })

  it('should call onCampSelect when a camp is clicked', async () => {
    const user = userEvent.setup()
    render(<SearchPanel {...defaultProps} />)

    await waitFor(() => {
      expect(screen.getByText('Test Camp Alpha')).toBeInTheDocument()
    })

    await user.click(screen.getByText('Test Camp Alpha'))

    expect(defaultProps.onCampSelect).toHaveBeenCalledWith(mockCamps[0])
  })

  it('should handle an empty camps array', () => {
    render(<SearchPanel {...defaultProps} camps={[]} />)

    expect(screen.getByPlaceholderText(/search camps/i)).toBeInTheDocument()
    expect(screen.queryByText('Test Camp Alpha')).not.toBeInTheDocument()
  })
})

import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import Legend from '../../components/Legend'

describe('Legend', () => {
  it('should render the legend header and all status items when expanded', () => {
    render(<Legend theme="2024" isExpanded={true} />)

    expect(screen.getByText('BEDucator Program Progress')).toBeInTheDocument()
    expect(screen.getByText('Started BEDucator program')).toBeInTheDocument()
    expect(screen.getByText('Distributed Consent Policy')).toBeInTheDocument()
    expect(screen.getByText('Scheduled BED talk')).toBeInTheDocument()
  })

  it('should render without a theme prop (falls back to the 2024 theme)', () => {
    render(<Legend isExpanded={true} />)

    expect(screen.getByText('BEDucator Program Progress')).toBeInTheDocument()
  })

  it('should show "Live data" when the active source is airtable', () => {
    render(
      <Legend
        theme="2024"
        isExpanded={true}
        dataMetadata={{ source: 'airtable', generatedAt: '2026-06-01T00:00:00.000Z' }}
      />
    )

    expect(screen.getAllByText('Live data').length).toBeGreaterThan(0)
  })

  it('should show the snapshot date when serving the static fallback', () => {
    render(
      <Legend
        theme="2024"
        isExpanded={true}
        dataMetadata={{ source: 'static', generatedAt: '2026-06-01T00:00:00.000Z' }}
      />
    )

    expect(screen.getAllByText(/Snapshot from/).length).toBeGreaterThan(0)
  })

  it('should fall back to the build date when no data metadata is available', () => {
    render(<Legend theme="2024" isExpanded={true} />)

    expect(screen.getAllByText(/Last Updated:/).length).toBeGreaterThan(0)
  })
})

// UEP-37: the two dashboard cards a contractor reads about their own work.
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import FlowLedger from './charts/FlowLedger'
import PipThisMonth from './PipThisMonth'

const flows = (over = {}) => ({
  shamsi_year: 1405, shamsi_month: 9, label: 'Azar', is_open: true,
  opening_remaining: 4, new_onair: 2, new_assignments: 2, dt_completed: 1,
  moved_away: 0, closing_remaining: 5, ...over,
})
const figures = () => screen.getAllByTestId('dt-flow-bar').map(
  (bar) => [bar.dataset.step, bar.querySelector('.dt-flow-figure-text').textContent])

describe('What moved for a contractor', () => {
  it('has no moved row when nothing moved', () => {
    render(<FlowLedger flows={flows()} monthLabel="Azar" />)
    expect(figures().map(([step]) => step)).toEqual(['opening', 'arrived', 'completed', 'closing'])
  })

  it('adds Moved to another contractor when a site left', () => {
    render(<FlowLedger flows={flows({ moved_away: 3, closing_remaining: 2 })} monthLabel="Azar" />)
    expect(screen.getByText('Moved to another contractor')).toBeInTheDocument()
    expect(figures()).toEqual([['opening', '4'], ['arrived', '+2'], ['completed', '−1'],
      ['moved', '−3'], ['closing', '2']])
    expect(screen.getByRole('img')).toHaveAccessibleName(/3 moved to another contractor/)
  })
})

describe('PIP this month for a contractor', () => {
  const card = (over) => render(
    <MemoryRouter>
      <PipThisMonth state={{ data: {
        shamsi_year: 1405, shamsi_month: 9, month_label: 'Azar 1405', pip: 0, assigned: 0, actual: 0,
        achievement_percent: null, committed_contractors: null, uncommitted_contractors: null,
        rows: [], ...over,
      }, loading: false, error: null }} />
    </MemoryRouter>,
  )

  it('never counts other contractors', () => {
    const { container } = card()
    expect(container.querySelector('.dt-pip-uncommitted')).toHaveTextContent(
      'You have no approved PIP, so nothing is committed and nothing is scored.')
  })

  it('still counts them for staff', () => {
    const { container } = card({ committed_contractors: 1, uncommitted_contractors: 3 })
    expect(container.querySelector('.dt-pip-uncommitted')).toHaveTextContent(
      '1 of 4 contractors have an approved PIP, so nothing is committed and nothing is scored.')
  })
})

// The unfiltered Home: what is unfinished on each card, grouped by holder, the
// steps on request, and the queues the totals do not count.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../context/AuthContext', () => ({ useAuth: () => globalThis.withSeededAccess({ user: { id: 1, role: { name: 'PM' } } }) }))

const SummaryCard = (await import('./SummaryCard')).default
const { extraTickets, hasUnfinished, summaryCard } = await import('./progressModel')

const parts = (counts) => ({
  total: Object.values(counts).reduce((a, b) => a + b, 0),
  parts: Object.entries(counts).map(([key, count]) => ({ key, count })),
})
const progress = {
  drive_test: parts({ hc_assign: 121, hc_check: 30, hc_review: 8, fix: 27, dt_assign: 14, dt_test: 22, dt_review: 6 }),
  acceptance: parts({ both: 326, ict_only: 247, cra_only: 293 }),
}
const ticket = (queue_key, count, over) => ({
  queue_key, short_label: queue_key, url: '/x', unit: 'sites', holder: 'self', count, late: 0,
  due_soon: 0, on_time: count, no_date: 0, ...over,
})
const DT = { key: 'drive_test', tickets: [ticket('dt_review', 6), ticket('submit_to_ict', 4, { unit: 'villages' })] }

const show = (group, open = vi.fn()) => render(
  <MemoryRouter>
    <SummaryCard group={group} summary={summaryCard(group, progress, false)} onOpenQueue={open} />
  </MemoryRouter>,
)

describe('Home summary cards', () => {
  it('splits the unfinished sites by holder, and the holders add up to the total', () => {
    const card = summaryCard(DT, progress, false)
    expect(card.total).toBe(228)
    expect(card.parts.map((p) => p.count)).toEqual([149, 52, 27])
    expect(card.parts.reduce((n, p) => n + p.count, 0)).toBe(card.total)
  })

  it('swaps the holders for every step on request', () => {
    show(DT)
    expect(screen.queryByTestId('step-hc_assign')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'View all steps' }))
    expect(screen.getByTestId('step-hc_assign')).toHaveTextContent('121')
    expect(screen.getByRole('link', { name: /To assign for health check/ })).toHaveAttribute('href', '/health-check?tab=assign')
    expect(screen.getByRole('button', { name: 'Back to summary' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('keeps a row for a queue the total does not count', () => {
    expect(extraTickets(DT).map((t) => t.queue_key)).toEqual(['submit_to_ict'])
    show(DT)
    expect(screen.getByTestId('count-submit_to_ict')).toHaveTextContent('4')
    expect(screen.queryByTestId('count-dt_review')).toBeNull()
  })

  it('shows acceptance without a dropdown, each line opening Filing', () => {
    show({ key: 'acceptance', tickets: [] })
    const card = screen.getByRole('article')
    expect(within(card).getByTestId('total-acceptance')).toHaveTextContent('866')
    expect(within(card).queryByRole('button', { name: 'View all steps' })).toBeNull()
    // A village that waits for both is in both numbers, and once in the total.
    expect(within(card).getByRole('link', { name: /Pending ICT/ })).toHaveAttribute('href', '/filing?authority=ICT')
    expect(within(card).getByTestId('part-ict')).toHaveTextContent('573')
    expect(within(card).getByTestId('part-cra')).toHaveTextContent('619')
    expect(card).toHaveTextContent('326 wait for both')
  })

  it('gives a contractor the same lines, and their own rejections as their action', () => {
    const group = { key: 'acceptance', tickets: [ticket('case_rejected_contractor', 3, { unit: 'villages' })] }
    expect(summaryCard(group, progress, true).parts.map((p) => p.label))
      .toEqual(['Pending ICT', 'Pending CRA', 'Your action'])
    expect(extraTickets(group)).toHaveLength(1)
  })

  it('opens the list behind a monthly plan line', () => {
    const open = vi.fn()
    const group = { key: 'plans', tickets: [ticket('plans_approve', 3, { unit: 'plans', label: 'Plan approvals' })] }
    show(group, open)
    fireEvent.click(screen.getByRole('button', { name: /Plan approvals/ }))
    expect(open).toHaveBeenCalledWith(group.tickets[0])
  })

  it('draws plain rows without progress, and knows when nothing is unfinished', () => {
    expect(summaryCard(DT, null, false)).toBeNull()
    expect(hasUnfinished(progress)).toBe(true)
    expect(hasUnfinished({ drive_test: parts({}), acceptance: parts({}) })).toBe(false)
  })
})

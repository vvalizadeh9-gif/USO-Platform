import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../../context/ToastContext'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../api/client', () => ({ default: { get: vi.fn() } }))
vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => globalThis.withSeededAccess({ user: { role: { name: 'PM' }, full_name: 'Pat PM' } }),
}))
const api = (await import('../../../api/client')).default
const RankingPage = (await import('./RankingPage.jsx')).default

const person = (name, qty, score) => ({ name, qty, score, villages: 10, done: 5, plan: 4, returned: 0, filed: 1, parts: { plan: 40, completion: 30, quality: 20 } })
const payload = { groups: {
  contractor: [person('Amir', 18, 87.7), person('Zohreh', 126, 89)],
  coordinator: [person('Coco', 5, 70)],
  regional_manager: [],
} }

beforeEach(() => { api.get.mockReset(); api.get.mockResolvedValue({ data: payload }) })

describe('Ranking page (UEP-70)', () => {
  it('shows three leagues with qty and score, and no Replay or Drive test', async () => {
    render(<ToastProvider><MemoryRouter><RankingPage /></MemoryRouter></ToastProvider>)
    const contractors = await screen.findByRole('region', { name: 'Contractors' })
    const rows = within(contractors).getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('Zohreh')
    expect(rows[0]).toHaveTextContent('126')
    expect(rows[0]).toHaveTextContent('89.0')
    expect(screen.getByRole('region', { name: 'Coordinators' })).toBeInTheDocument()
    expect(screen.getByText('Nobody in this league yet.')).toBeInTheDocument()
    expect(screen.queryByText(/replay/i)).toBeNull()
    expect(screen.queryByText(/drive test/i)).toBeNull()
  })

  it('opens the villages behind a qty', async () => {
    api.get.mockImplementation((path) => Promise.resolve({
      data: path === '/kpi/ranking/score/drill' ? { unit: 'villages', total: 1, villages: 1, sites: 1, items: [] } : payload,
    }))
    render(<ToastProvider><MemoryRouter><RankingPage /></MemoryRouter></ToastProvider>)
    fireEvent.click(await screen.findByRole('button', { name: 'Zohreh: 126 villages approved. Show them' }))
    await waitFor(() => expect(api.get.mock.calls.some(([p, c]) => p === '/kpi/ranking/score/drill' && c.params.person === 'Zohreh')).toBe(true))
  })

  it('re-ranks by qty and asks for the year to date', async () => {
    render(<ToastProvider><MemoryRouter><RankingPage /></MemoryRouter></ToastProvider>)
    await screen.findByRole('region', { name: 'Contractors' })
    fireEvent.click(screen.getByRole('button', { name: 'Year to date' }))
    await waitFor(() => expect(api.get.mock.calls.at(-1)[1].params.month).toBeUndefined())
    fireEvent.click(screen.getByRole('button', { name: 'ICT' }))
    await waitFor(() => expect(api.get.mock.calls.at(-1)[1].params.tech).toBe('ict'))
    fireEvent.click(screen.getByRole('button', { name: 'How the score works' }))
    expect(screen.getByText(/Plan, 40/)).toBeInTheDocument()
  })
})

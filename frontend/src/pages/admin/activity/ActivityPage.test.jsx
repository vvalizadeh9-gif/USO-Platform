// Admin › User activity (UEP-48): a cell opens that user's day; a custom
// range is checked before it is asked for.
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../api/client', () => ({ default: { get: vi.fn() } }))
vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => globalThis.withSeededAccess({ user: { role: { name: 'PM' } } }),
}))
vi.mock('../../../context/ToastContext', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock('../../../components/NotificationCenter', () => ({ default: () => null }))
const api = (await import('../../../api/client')).default
const ActivityPage = (await import('./ActivityPage.jsx')).default

const days = [{ date: '2026-12-10', shamsi: '19 Azar', label_fa: '۱۹ آذر', friday: false },
  { date: '2026-12-11', shamsi: '20 Azar', label_fa: '۲۰ آذر', friday: true }]
const summary = {
  from: '2026-12-10', to: '2026-12-11', days,
  tiles: { active_users: 1, accounts: 2, actions: 9, actions_per_day: 4.5, signins: 3, quiet_users: 1 },
  rows: [{ user_id: 7, name: 'A. Karimi', role: 'Coordinator', cells: [2, 7], total: 9, signins: 3, last_signin_days: 0 },
    { user_id: 8, name: 'M. Rahimi', role: 'Coordinator', cells: [0, 0], total: 0, signins: 0, last_signin_days: 12 }],
  quiet: [{ user_id: 8, name: 'M. Rahimi', role: 'Coordinator', last_signin_days: 12 }],
  roles: ['Coordinator'], max_cell: 7,
}

beforeEach(() => {
  api.get.mockReset()
  api.get.mockImplementation((path, config) => {
    if (path === '/admin/activity/summary') return Promise.resolve({ data: summary })
    if (path === '/admin/activity/feed') {
      return Promise.resolve({ data: { items: [{ id: 1, time: '10:42', action: 'Validated an ICT letter', kind: 'change', record: 'V-1204' }], truncated: false, params: config.params } })
    }
    return Promise.reject(new Error(`unexpected ${path}`))
  })
})

const renderAt = (path) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes><Route path="/admin/activity" element={<ActivityPage />} /></Routes>
  </MemoryRouter>,
)

describe('User activity', () => {
  it('names the quiet users on a press, and that user\'s day', async () => {
    renderAt('/admin/activity')
    await userEvent.click(await screen.findByRole('button', { name: 'Show names' }))
    expect(screen.getByText(/12 days ago/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'A. Karimi, 20 Azar: 7 actions' }))
    expect(await screen.findByText('Validated an ICT letter')).toBeInTheDocument()
    expect(screen.getByText('V-1204')).toBeInTheDocument()
    const feed = api.get.mock.calls.filter(([p]) => p === '/admin/activity/feed').at(-1)[1].params
    expect(feed).toEqual({ user_id: 7, day: '2026-12-11' })
  })

  it('asks for the range in the URL', async () => {
    renderAt('/admin/activity?range=30&role=Coordinator')
    await screen.findByText('Actions per user, per day', { exact: false })
    const asked = api.get.mock.calls.find(([p]) => p === '/admin/activity/summary')[1].params
    expect(asked).toEqual({ range: '30', role: 'Coordinator' })
  })

  it('does not ask for a custom range longer than 92 days', async () => {
    renderAt('/admin/activity?range=custom&from=2026-08-01&to=2026-12-01')
    expect(await screen.findByRole('alert')).toHaveTextContent('At most 92 days.')
    await waitFor(() => expect(api.get.mock.calls.some(([p]) => p === '/admin/activity/summary')).toBe(false))
  })
})

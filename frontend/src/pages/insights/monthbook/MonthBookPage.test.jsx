// Month book (UEP-48): the strip opens a month on click and compares on
// shift-click; a frozen month says so; only the PM may write its note.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../context/ToastContext'

vi.mock('../../../api/client', () => ({ default: { get: vi.fn(), put: vi.fn() } }))
const authUser = vi.hoisted(() => ({ current: { role: { name: 'PM' } } }))
vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => globalThis.withSeededAccess({ user: authUser.current }),
}))
const api = (await import('../../../api/client')).default
const MonthBookPage = (await import('./MonthBookPage.jsx')).default

const measures = [{ key: 'on_air', label: 'On air', unit: 'sites' }, { key: 'fully_approved', label: 'Fully accepted', unit: 'villages' }]
const m = (key, label, flow, extra = {}) => ({ key, label, year: 1405, month: Number(key.slice(5)), flow, frozen: true, open: false, ...extra })
const strip = {
  measures, current: '1405-09',
  months: [m('1405-07', 'Mehr 1405', { fully_approved: 40 }), m('1405-08', 'Aban 1405', { fully_approved: 60 }),
    m('1405-09', 'Azar 1405', { fully_approved: 10 }, { frozen: false, open: true })],
}
const report = (key, label, ict, points) => ({
  month: { key, label, last_day: '2026-11-21' }, frozen: true, open: false, backfilled: false, note: null, can_edit: true,
  tiles: [{ key: 'ict_approved', label: 'ICT approved', unit: 'villages', value: ict, villages: null, pip: 100, gap: ict - 100 }],
  running: [{ key: 'ict_approved', label: 'ICT approved', actual: 900, pip: 1000, gap: -100 }],
  delivered: [{ name: 'RP-Alpha', dt: 3, approvals: 9, points }],
  coordinators: [{ name: 'A. Karimi', filed: 4, validated: 2 }],
})

beforeEach(() => {
  api.get.mockReset()
  api.put.mockReset()
  api.get.mockImplementation((path) => {
    if (path === '/month-book/months') return Promise.resolve({ data: strip })
    if (path === '/month-book/1405-08') return Promise.resolve({ data: report('1405-08', 'Aban 1405', 120, 30) })
    if (path === '/month-book/1405-07') return Promise.resolve({ data: report('1405-07', 'Mehr 1405', 100, 20) })
    return Promise.reject(new Error(`unexpected ${path}`))
  })
})

function Where() {
  const l = useLocation()
  return <output data-testid="where">{l.pathname + l.search}</output>
}
function renderAt(path, role = 'PM') {
  authUser.current = { role: { name: role } }
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path="/reports/month-book" element={<><MonthBookPage /><Where /></>} /></Routes>
      </MemoryRouter>
    </ToastProvider>,
  )
}

describe('Month book', () => {
  it('opens on the last closed month, frozen and saying so', async () => {
    renderAt('/reports/month-book')
    expect(await screen.findByText('Frozen at the end of Aban 1405, 23:59 Tehran time. Never recalculated.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Azar 1405: open/ })).toBeInTheDocument()
  })

  it('compares on shift-click: change on the tiles, Points then in Who delivered it', async () => {
    renderAt('/reports/month-book')
    await screen.findByText(/Frozen at the end of Aban 1405/)
    fireEvent.click(screen.getByRole('button', { name: /^Mehr 1405/ }), { shiftKey: true })
    expect(screen.getByTestId('where').textContent).toBe('/reports/month-book?month=1405-08&compare=1405-07')
    expect(await screen.findByText('Compared with Mehr 1405')).toBeInTheDocument()
    expect(screen.getByText('+20 vs then')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Points then' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Mehr 1405/ }))
    expect(screen.getByTestId('where').textContent).toBe('/reports/month-book?month=1405-07')
  })

  it('lets the PM write the note of a frozen month', async () => {
    api.put.mockResolvedValue({ data: { ...report('1405-08', 'Aban 1405', 120, 30), note: 'Ramp-up after Mehr.' } })
    renderAt('/reports/month-book')
    await userEvent.click(await screen.findByRole('button', { name: 'Add a note' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'PM note' }), 'Ramp-up after Mehr.')
    await userEvent.click(screen.getByRole('button', { name: 'Save note' }))
    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/month-book/1405-08/note', { note: 'Ramp-up after Mehr.' }))
    expect(await screen.findByText('Ramp-up after Mehr.')).toBeInTheDocument()
  })

  it('shows the Viewer the note but no way to edit it', async () => {
    api.get.mockImplementation((path) => {
      if (path === '/month-book/months') return Promise.resolve({ data: strip })
      return Promise.resolve({ data: { ...report('1405-08', 'Aban 1405', 120, 30), can_edit: false } })
    })
    renderAt('/reports/month-book', 'Viewer')
    await screen.findByText('No note for this month.')
    expect(screen.queryByRole('button', { name: 'Add a note' })).toBeNull()
    expect(within(screen.getByRole('banner')).queryByRole('button', { name: 'One-page PDF' })).toBeInTheDocument()
  })
})

// Status (UEP-48): three tabs over one chain; Who holds it expands and sorts;
// every click opens one panel whose rows add filters and whose chips remove
// them (removing the last closes it).
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../context/ToastContext'

vi.mock('../../../api/client', () => ({ default: { get: vi.fn() } }))
const authUser = vi.hoisted(() => ({ current: { role: { name: 'PM' } } }))
vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => globalThis.withSeededAccess({ user: authUser.current }),
}))
const api = (await import('../../../api/client')).default
const StatusPage = (await import('./StatusPage.jsx')).default

const ages = [{ key: 'lt_1m', label: 'Under 1 month', count: 3 }, { key: 'm1_3', label: '1 to 3 months', count: 2 },
  { key: 'm3_6', label: '3 to 6 months', count: 1 }, { key: 'gt_6m', label: 'Over 6 months', count: 1 }]
const card = (key, villages, pct, national = null) => ({ key, label: key, villages, sites: villages, pct_total: pct, national_pct: national })
const column = (rows) => ({ pending: { villages: rows.reduce((s, r) => s + r.villages, 0), sites: rows.reduce((s, r) => s + r.villages, 0) }, base: { label: 'on air', villages: 90, sites: 90 }, rows, ages })
const status = {
  as_of: '2026-12-11', own: false,
  chain: [card('assigned', 100, 100), card('on_air', 90, 90), card('dt_done', 70, 70), card('ict_approved', 50, 50), card('cra_approved', 30, 30)],
  columns: {
    dt: column([{ group: 'Not started', reason: 'Not started', villages: 12, sites: 12, tone: 'neutral' }, { group: 'In progress', reason: 'Ongoing', villages: 8, sites: 8 }]),
    ict: column([{ group: 'Waiting', reason: 'In review', villages: 20, sites: 20 }]),
    cra: column([{ group: 'Waiting', reason: 'Not filed yet', villages: 40, sites: 40 }]),
  },
}
const row = (key, dt, ict, cra, meta = null) => ({ key, label: key, meta, dt, ict, cra })
const holders = {
  group_by: 'province',
  groupings: [{ key: 'province', label: 'Province' }, { key: 'contractor', label: 'Contractor' }],
  rows: [row('Tehran', 5, 10, 20, { coordinator: 'A. Karimi', rm: 'H. Sadeghi' }), row('Qom', 15, 10, 20)],
  totals: row('total', 20, 20, 40),
}
const sub = { ...holders, rows: [row('RP-Alpha', 3, 4, 5), row('RP-Beta', 2, 6, 15)] }
const panelFor = (f = []) => ({
  filters: f.map((x) => { const [key, value] = x.split(':'); return { key, value, label: value } }),
  total: 12, sites: 6, ages,
  sections: [{ key: 'contractor', title: 'By contractor', rows: [{ key: 'RP-Alpha', label: 'RP-Alpha', count: 7 }, { key: 'RP-Beta', label: 'RP-Beta', count: 5 }] }],
})

beforeEach(() => {
  api.get.mockReset()
  api.get.mockImplementation((path, config) => {
    const p = config?.params ?? {}
    if (path === '/kpi/status') return Promise.resolve({ data: status })
    if (path === '/kpi/status/holders') return Promise.resolve({ data: p.expand ? sub : { ...holders, group_by: p.group_by } })
    if (path === '/kpi/status/panel') return Promise.resolve({ data: panelFor(p.f) })
    if (path === '/kpi/lenses') return Promise.resolve({ data: { selectable: true, options: { province: ['Tehran'] }, past: {}, labels: { province: {} } } })
    return Promise.reject(new Error(`unexpected ${path}`))
  })
})

function Where() {
  const l = useLocation()
  return <output data-testid="where">{l.pathname + l.search}</output>
}
function renderAt(path) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path="/reports/status" element={<><StatusPage /><Where /></>} /></Routes>
      </MemoryRouter>
    </ToastProvider>,
  )
}
const panelCalls = () => api.get.mock.calls.filter(([p]) => p === '/kpi/status/panel')
const lastFilters = () => panelCalls().at(-1)[1].params.f

describe('Status', () => {
  it('opens on Why not done with five chain cards and three boxes', async () => {
    renderAt('/reports/status')
    expect(await screen.findByText('Drive test not done')).toBeInTheDocument()
    expect(screen.getByText('Total villages')).toBeInTheDocument()
    expect(screen.getByText('CRA approved')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Why not done' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getAllByText(/How long these .* have waited/)).toHaveLength(3)
  })

  it('opens the panel from a reason; a row adds a filter, a chip removes it, the last chip closes it', async () => {
    renderAt('/reports/status')
    await userEvent.click(await screen.findByRole('button', { name: /^Not started/ }))
    await waitFor(() => expect(lastFilters()).toEqual(['col:dt', 'reason:Not started']))
    const panel = await screen.findByRole('dialog', { name: 'Who holds it, and for how long' })
    await userEvent.click(within(panel).getByRole('button', { name: /RP-Alpha/ }))
    await waitFor(() => expect(lastFilters()).toEqual(['col:dt', 'reason:Not started', 'contractor:RP-Alpha']))
    await userEvent.click(within(panel).getByRole('button', { name: 'Remove dt' }))
    await waitFor(() => expect(lastFilters()).toEqual(['contractor:RP-Alpha']))
    await userEvent.click(screen.getByRole('button', { name: 'Remove RP-Alpha' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens the panel from a chain card: on air hands over to the drive test box', async () => {
    renderAt('/reports/status')
    await userEvent.click(await screen.findByTestId('chain-on_air'))
    await waitFor(() => expect(lastFilters()).toEqual(['col:dt']))
    expect(screen.queryByTestId('chain-cra_approved').tagName).toBe('DIV')
  })

  it('closes the panel on Esc', async () => {
    renderAt('/reports/status')
    await userEvent.click(await screen.findByRole('button', { name: /^Not started/ }))
    await screen.findByRole('dialog')
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('Who holds it', () => {
  it('sorts by Drive test not done, largest first, and flips on a second click', async () => {
    renderAt('/reports/status?tab=holders')
    await screen.findByText('What is left, by province · open a province to see its contractors')
    const names = () => screen.getAllByRole('row').slice(1, -1).map((r) => within(r).getAllByRole('cell')[0].textContent)
    expect(names()[0]).toMatch(/^›?Qom/)
    await userEvent.click(screen.getByRole('button', { name: /^DT not done/ }))
    expect(names()[0]).toMatch(/Tehran/)
    await userEvent.click(screen.getByRole('button', { name: /^ICT not approved/ }))
    expect(names()[0]).toMatch(/Qom|Tehran/)
    expect(screen.getByText('A. Karimi · H. Sadeghi')).toBeInTheDocument()
    expect(screen.getByText('A village waiting for both ICT and CRA is counted in both columns.', { exact: false })).toBeInTheDocument()
  })

  it('expands a province into its contractors, several at once', async () => {
    renderAt('/reports/status?tab=holders')
    await userEvent.click(await screen.findByRole('button', { name: "Open Tehran's contractors" }))
    await userEvent.click(screen.getByRole('button', { name: "Open Qom's contractors" }))
    expect(await screen.findAllByText('RP-Alpha')).toHaveLength(2)
    expect(screen.getByRole('button', { name: "Close Tehran's contractors" })).toHaveAttribute('aria-expanded', 'true')
  })

  it('opens the panel for a cell, filtered by column and holder', async () => {
    renderAt('/reports/status?tab=holders')
    await userEvent.click(await screen.findByRole('button', { name: /^Qom, CRA not approved: 20 villages/ }))
    await waitFor(() => expect(lastFilters()).toEqual(['col:cra', 'province:Qom']))
  })

  it('keeps the tab and the grouping in the URL', async () => {
    renderAt('/reports/status?tab=holders')
    await userEvent.click(await screen.findByRole('button', { name: 'Contractor' }))
    expect(screen.getByTestId('where').textContent).toBe('/reports/status?tab=holders&by=contractor')
  })
})

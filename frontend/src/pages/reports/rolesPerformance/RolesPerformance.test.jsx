// Roles Performance: what each role is offered, and the promises that fail
// quietly -- an old bookmark that drops the scope, a Month that sneaks a
// comparison back in, a column that does not add up, a denominator on Area,
// a ranking out of order, a sign flipped by bidi next to a Persian name.
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../context/ToastContext'

vi.mock('../../../api/client', () => ({ default: { get: vi.fn() } }))
vi.mock('../CoverageMap.jsx', () => ({ default: () => <div>coverage map</div> }))

const authUser = vi.hoisted(() => ({ current: { role: { name: 'PM' }, full_name: 'Pat PM' } }))
vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => globalThis.withSeededAccess({ user: authUser.current }),
}))

const api = (await import('../../../api/client')).default
const RolesPerformance = (await import('./RolesPerformance.jsx')).default

const month = (y, m, label) => ({ year: y, month: m, label_fa: label })
const owner = (name, now) => ({
  name, now, ref: 0, delta: now, lower_is_better: false, recorded: true, ref_recorded: true,
})
const row = (key, label, unit, now, over = {}) => ({
  key, label, unit, now, ref: 7, delta: now - 7, lower_is_better: false, recorded: true,
  ref_recorded: true, villages: null, owners: null,
  owners_by: {
    contractor: [owner('Alpha', Math.ceil(now / 2)), owner('Beta', Math.floor(now / 2)),
      owner('Gamma', 0)],
    rm: [owner('حسین', now - 1), owner('Karimi', 0), owner('Unattributed', 1)],
    coordinator: [owner('Amir', now)],
  },
  ...over,
})

const monthPayload = (params = {}) => {
  const shown = params.month === '1405-05' ? month(1405, 5, 'مرداد ۱۴۰۵') : month(1405, 6, 'شهریور ۱۴۰۵')
  const closedBefore = shown.month < 7
  return {
    month: shown,
    ref_month: month(1405, shown.month - 1, ''),
    running: false,
    day: null,
    days_in_month: 31,
    ref_day: 31,
    by: 'owners',
    recorded_from: month(1405, 7, 'مهر ۱۴۰۵'),
    current_month: month(1405, 7, 'مهر ۱۴۰۵'),
    first_year: 1404,
    undated_on_air: 0,
    last_cpm_import: null,
    sections: [
      { key: 'delivery', title: 'Project delivery', block: { value: 5, unit: 'sites' }, rows: [
        row('on_air', 'On air', 'sites', 12, { villages: { now: 30 } }),
        row('dt_done', 'DT done', 'sites', 10),
      ] },
      { key: 'acceptance', title: 'Acceptance', block: { value: 10, unit: 'villages' }, rows: [
        row('ict_approved', 'ICT approved', 'villages', 9),
        row('cra_approved', 'CRA approved', 'villages', 0),
        closedBefore && params.month === '1405-05'
          ? row('fully_approved', 'Fully approved', 'villages', null,
            { recorded: false, owners_by: null })
          : row('fully_approved', 'Fully approved', 'villages', 8),
      ] },
      { key: 'full_config', title: 'Full config', block: { value: 5, unit: 'sites' }, rows: [
        row('full_config', 'Became full config', 'sites', 4),
        row('fell_back', 'Fell back', 'sites', 3, { lower_is_better: true }),
      ] },
      { key: 'problematic', title: 'Problematic', block: { value: 5, unit: 'sites' }, rows: [
        row('problem_resolved', 'Resolved', 'sites', 2),
        row('problem_new', 'New problems', 'sites', 5, { lower_is_better: true }),
      ] },
    ],
  }
}

const m = (count, rate) => ({ count, rate })
const st = (eligible, dt, ict, cra, full) => ({
  eligible,
  dt: { approved: dt, pending: eligible - dt },
  ict: { approved: ict, pending: eligible - ict },
  cra: { approved: cra, pending: eligible - cra },
  full: { approved: full, pending: eligible - full },
})
const areaRow = (name, full, low = false) => ({
  name, gaps_key: name, villages: 100, low_sample: low,
  measures: { onair: m(90, 90), dt: m(80, 80), full: m(full, full), ict: m(60, 75), cra: m(50, 62.5) },
  stages: st(100, 80, 60, 50, full),
})
const areaPayload = (params = {}) => {
  const scoped = Boolean(params.lens)
  return {
    scope: scoped
      ? { lens: params.lens, key: params.key, label: params.key, chip: '6 provinces',
        selectable: true, past: false, provinces: 6, cra_regions: 2 }
      : { lens: 'country', key: 'Whole country', label: 'Whole country', chip: '31 provinces',
        selectable: true, past: false, provinces: 31, cra_regions: 9 },
    as_of: '2026-10-01T08:00:00Z',
    read_only: false,
    totals: {
      villages: 5210, onair: m(4742, 91), dt: m(4428, 85), full: m(2657, 51),
      ict: m(3188, 72), cra: m(3100, 70),
    },
    stages: st(4742, 4400, 3188, 3100, 2400),
    national: { onair: 88, dt: 85, full: 51, ict: 72, cra: 70 },
    breakdown: params.breakdown ?? 'province',
    breakdowns: ['province', 'region', 'contractor', 'coordinator', 'rm'],
    rows: [areaRow('Yazd', 60), areaRow('Qom', 40), areaRow('Ilam', 40), areaRow('Zanjan', 10, true),
      areaRow('Fars', 51)],
    low_sample_threshold: 10,
  }
}

function respond(routes) {
  api.get.mockImplementation((path, config) => {
    const handler = routes[path]
    if (!handler) return Promise.resolve({ data: { options: {}, past: {}, labels: {} } })
    return Promise.resolve({ data: typeof handler === 'function' ? handler(config?.params ?? {}) : handler })
  })
}

function Where() {
  const location = useLocation()
  return <output data-testid="where">{location.pathname + location.search}</output>
}

function renderAt(path, role, name = 'Pat Person') {
  authUser.current = { role: { name: role }, full_name: name }
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/reports/kpi" element={<RolesPerformance />} />
          <Route path="/reports/kpi/:tab" element={<><RolesPerformance /><Where /></>} />
          <Route path="/reports/gaps" element={<Where />} />
          <Route path="/" element={<div>home</div>} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  )
}

const where = () => screen.getByTestId('where').textContent
const tabNames = () =>
  within(screen.getByRole('tablist', { name: 'Roles performance views' }))
    .getAllByRole('tab').map((t) => t.textContent)

beforeEach(() => {
  api.get.mockReset()
  respond({ '/kpi/month': monthPayload, '/kpi/area': areaPayload })
})

describe('tabs and landing per role', () => {
  it.each(['PM', 'Viewer'])('%s gets Daybook, Status, Ranking, Month, Area, Map and lands on Month', async (role) => {
    renderAt('/reports/kpi', role)
    await waitFor(() => expect(tabNames()).toEqual(['Daybook', 'Status', 'Ranking', 'Month', 'Area', 'Map']))
    expect(screen.getByRole('tab', { name: 'Month' })).toHaveAttribute('aria-selected', 'true')
  })

  it.each(['RegionalManager', 'Coordinator', 'Contractor'])('%s lands on My area', async (role) => {
    renderAt('/reports/kpi', role)
    await waitFor(() => expect(tabNames()).toEqual(['Daybook', 'Status', 'Ranking', 'My area', 'Map']))
    expect(screen.getByRole('tab', { name: 'My area' })).toHaveAttribute('aria-selected', 'true')
  })

  it.each(['performance', 'compare'])('redirects an old /%s link, keeping the scope', async (old) => {
    renderAt(`/reports/kpi/${old}?lens=rm&key=Nobakht`, 'PM')
    await waitFor(() => expect(where()).toBe('/reports/kpi/month?lens=rm&key=Nobakht'))
    renderAt(`/reports/kpi/${old}?lens=rm&key=Nobakht`, 'RegionalManager')
    await waitFor(() =>
      expect(screen.getAllByTestId('where').at(-1).textContent)
        .toBe('/reports/kpi/area?lens=rm&key=Nobakht'))
  })

  it('sends a confined role asking for Month to their own landing', async () => {
    renderAt('/reports/kpi/month', 'Coordinator')
    await waitFor(() => expect(where()).toBe('/reports/kpi/area'))
    expect(api.get).not.toHaveBeenCalledWith('/kpi/month', expect.anything())
  })

  it('shows a confined role their name and scope chip, not a picker', async () => {
    respond({ '/kpi/area': () => ({ ...areaPayload(), scope: { ...areaPayload().scope, lens: 'rm',
      key: 'Nobakht', label: 'Nobakht', chip: '6 provinces · 2 CRA regions', selectable: false } }) })
    renderAt('/reports/kpi/area', 'RegionalManager', 'Reza Nobakht')
    expect(await screen.findByRole('heading', { name: /Reza Nobakht/ })).toBeInTheDocument()
    expect(await screen.findByText('6 provinces · 2 CRA regions')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Whose figures' })).toBeNull()
    expect(screen.queryByText(/Roles Performance ·/)).toBeNull()
  })

  it('sends Admin home', async () => {
    renderAt('/reports/kpi', 'Admin')
    expect(await screen.findByText('home')).toBeInTheDocument()
  })
})

describe('Month', () => {
  const measures = () => screen.getByRole('region', { name: 'Measures' })
  const pressed = () => within(measures()).getAllByRole('button', { pressed: true })

  it('asks for the three owner lists at once and opens on Fully approved', async () => {
    renderAt('/reports/kpi/month', 'PM')
    await screen.findByRole('button', { name: /Choose month/ })
    expect(api.get).toHaveBeenCalledWith('/kpi/month', { params: { by: 'owners' } })
    expect(pressed().map((b) => b.dataset.measure)).toEqual(['fully_approved'])
    expect(screen.getByRole('heading', { name: 'Fully approved' })).toBeInTheDocument()
    expect(screen.getByText('Whole month')).toBeInTheDocument()
  })

  it('respects ?measure= and keeps the choice in the URL', async () => {
    const user = userEvent.setup()
    renderAt('/reports/kpi/month?measure=dt_done', 'PM')
    await screen.findByRole('heading', { name: 'DT done' })
    await user.click(within(measures()).getByRole('button', { name: /New problems/ }))
    expect(where()).toContain('measure=problem_new')
    expect(pressed()).toHaveLength(1)
  })

  it('always shows three columns, each adding up to the total', async () => {
    renderAt('/reports/kpi/month', 'PM')
    const columns = await screen.findAllByRole('region', { name: /Contractors|Regional managers|Coordinators/ })
    expect(columns.map((c) => c.getAttribute('aria-label')))
      .toEqual(['Contractors', 'Regional managers', 'Coordinators'])
    for (const column of columns) {
      const counts = [...column.querySelectorAll('.rp-owner-count')].map((n) => Number(n.textContent))
      expect(counts.reduce((a, b) => a + b, 0)).toBe(8)
    }
  })

  it('colours only the top two owners, Unattributed last and hatched', async () => {
    renderAt('/reports/kpi/month', 'PM')
    const rm = await screen.findByRole('region', { name: 'Regional managers' })
    expect([...rm.querySelectorAll('.rp-swatch')].map((s) => s.dataset.rank)).toEqual(['1', 'none'])
    const contractors = screen.getByRole('region', { name: 'Contractors' })
    expect([...contractors.querySelectorAll('.rp-strip-seg')].map((s) => s.dataset.rank))
      .toEqual(['1', '2'])
    expect(within(rm).queryByRole('button', { name: /Unattributed/ })).toBeNull()
  })

  it('uses slate, not the accent, where fewer is better', async () => {
    const first = renderAt('/reports/kpi/month?measure=fell_back', 'PM')
    const contractors = await screen.findByRole('region', { name: 'Contractors' })
    expect(contractors).toHaveClass('rp-fewer')
    first.unmount()
    renderAt('/reports/kpi/month?measure=dt_done', 'PM')
    const other = await screen.findByRole('region', { name: 'Contractors' })
    expect(other).not.toHaveClass('rp-fewer')
  })

  it('collapses owners with none into one line', async () => {
    renderAt('/reports/kpi/month', 'PM')
    const contractors = await screen.findByRole('region', { name: 'Contractors' })
    expect(within(contractors).queryByText('Gamma')).toBeNull()
    expect(within(contractors).getByText('1 with none this month')).toHaveAttribute('title', 'Gamma')
  })

  it('opens an owner in Area scoped to them', async () => {
    const user = userEvent.setup()
    renderAt('/reports/kpi/month', 'PM')
    const contractors = await screen.findByRole('region', { name: 'Contractors' })
    await user.click(within(contractors).getByRole('button', { name: /Alpha/ }))
    await waitFor(() => expect(where()).toBe('/reports/kpi/area?lens=contractor&key=Alpha'))
  })

  it('shows no delta and no previous-month text anywhere', async () => {
    renderAt('/reports/kpi/month', 'PM')
    await screen.findByRole('region', { name: 'Contractors' })
    const page = document.querySelector('.rp').textContent
    expect(page).not.toMatch(/last month|compared with|[+−]\d/)
    expect(document.querySelector('.rp-delta')).toBeNull()
  })

  it('keeps numbers in their own LTR span, apart from RTL names', async () => {
    renderAt('/reports/kpi/month', 'PM')
    const name = await screen.findByText('حسین')
    expect(name).toHaveAttribute('dir', 'auto')
    const value = within(name.closest('button')).getByText('7')
    expect(value).toHaveAttribute('dir', 'ltr')
    expect(value.contains(name) || name.contains(value)).toBe(false)
  })

  it('opens the picker from the title: future months off, This month so far works', async () => {
    const user = userEvent.setup()
    renderAt('/reports/kpi/month', 'PM')
    const title = await screen.findByRole('button', { name: /Choose month/ })
    await user.click(title)
    const dialog = screen.getByRole('dialog', { name: 'Choose month' })
    expect(within(dialog).getByRole('button', { name: /آبان/ })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: /مهر/ })).toHaveTextContent('so far')
    expect(within(dialog).getByRole('button', { name: 'Next year' })).toBeDisabled()
    await user.click(within(dialog).getByRole('button', { name: 'This month so far' }))
    expect(where()).toContain('month=1405-07')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('closes the picker on Escape and gives focus back to the title', async () => {
    const user = userEvent.setup()
    renderAt('/reports/kpi/month', 'PM')
    const title = await screen.findByRole('button', { name: /Choose month/ })
    await user.click(title)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(title).toHaveFocus()
  })

  it('says when a month was not recorded', async () => {
    renderAt('/reports/kpi/month?month=1405-05', 'PM')
    expect(await screen.findByText(/Not recorded\. UEP has recorded this since/)).toBeInTheDocument()
    expect(within(measures()).getByRole('button', { name: /Fully approved/ }))
      .toHaveTextContent('Not recorded')
  })

  it('says when there was nothing', async () => {
    renderAt('/reports/kpi/month?measure=cra_approved', 'PM')
    expect(await screen.findByText('Nothing this month.')).toBeInTheDocument()
  })

  it('opens on the server default month (the last closed one)', async () => {
    renderAt('/reports/kpi/month', 'PM')
    expect(await screen.findByRole('button', { name: /Choose month, شهریور ۱۴۰۵ shown/ }))
      .toBeInTheDocument()
    expect(api.get.mock.calls.find(([p]) => p === '/kpi/month')[1].params.month).toBeUndefined()
  })
})

describe('Area', () => {
  const heading = () => screen.findByRole('region', { name: 'Stages by province' })
  const names = () => [...document.querySelectorAll('.ar-row .ar-name')].map((n) => n.textContent)

  it('shows the four stages over eligible villages, with no national benchmark', async () => {
    renderAt('/reports/kpi/area', 'PM')
    await heading()
    const cards = within(screen.getByRole('region', { name: 'Stages' })).getAllByRole('button')
    expect(cards.map((c) => c.querySelector('.ar-kpi-title').textContent))
      .toEqual(['Drive Test', 'ICT Acceptance', 'CRA Acceptance', 'Full (ICT + CRA)'])
    // DT 4,400 of 4,742 eligible: 93%, approved and pending side by side.
    expect(cards[0]).toHaveTextContent('93%')
    expect(cards[0]).toHaveTextContent('Approved 4,400')
    expect(cards[0]).toHaveTextContent('Pending 342')
    expect(document.querySelector('.rp').textContent).not.toMatch(/national|benchmark|Small sample/i)
    expect(document.querySelector('.rp-header-note'))
      .toHaveTextContent('5,210 total villages · 4,742 on-air eligible')
  })

  it('explains the pending formulas on demand', async () => {
    const user = userEvent.setup()
    renderAt('/reports/kpi/area', 'PM')
    await heading()
    expect(screen.queryByRole('region', { name: 'Pending formulas' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Pending formulas' }))
    const box = screen.getByRole('region', { name: 'Pending formulas' })
    expect(box).toHaveTextContent('ICT Approved + ICT Pending = Eligible')
    expect(box).toHaveTextContent('3,188 + 1,554 = 4,742')
  })

  it('lists every row, small ones too, most Full pending first, with a status', async () => {
    renderAt('/reports/kpi/area', 'PM')
    await heading()
    expect(names()).toEqual(['Zanjan', 'Ilam', 'Qom', 'Fars', 'Yazd'])
    // Scope Full is 51%: Zanjan (10%) lags, Qom (40%) lags, Fars (51%) is on track.
    const status = (n) => document.querySelectorAll('.ar-row')[names().indexOf(n)]
      .querySelector('.ar-status').textContent
    expect(status('Zanjan')).toBe('Lag')
    expect(status('Fars')).toBe('On track')
    expect(status('Yazd')).toBe('On track')
  })

  it('filters lagging rows, by name, and sorts', async () => {
    const user = userEvent.setup()
    renderAt('/reports/kpi/area', 'PM')
    await heading()
    await user.click(screen.getByRole('button', { name: 'Lagging only' }))
    expect(names()).toEqual(['Zanjan', 'Ilam', 'Qom'])
    await user.click(screen.getByRole('button', { name: 'Lagging only' }))
    await user.type(screen.getByRole('searchbox', { name: 'Quick filter' }), 'ya')
    expect(names()).toEqual(['Yazd'])
  })

  it('spotlights a stage from its card, and clears it', async () => {
    const user = userEvent.setup()
    renderAt('/reports/kpi/area', 'PM')
    await heading()
    const card = within(screen.getByRole('region', { name: 'Stages' })).getAllByRole('button')[1]
    await user.click(card)
    expect(card).toHaveAttribute('aria-pressed', 'true')
    expect(document.querySelectorAll('.ar-row .ar-slot-focus').length).toBe(5)
    await user.click(screen.getByRole('button', { name: 'Clear focus' }))
    expect(card).toHaveAttribute('aria-pressed', 'false')
    expect(document.querySelector('.ar-slot-focus')).toBeNull()
  })

  it('opens a row in a drawer that reconciles each stage', async () => {
    const user = userEvent.setup()
    renderAt('/reports/kpi/area', 'PM')
    await heading()
    await user.click(screen.getByRole('button', { name: 'Qom: open details' }))
    const drawer = await screen.findByRole('dialog')
    expect(drawer).toHaveTextContent('100eligible (on-air) villages')
    expect(drawer).toHaveTextContent('60 approved + 40 pending = 100 eligible')
    expect(drawer).toHaveTextContent('Main bottleneck: CRA Acceptance')
    await user.click(within(drawer).getByRole('link', { name: 'Open in Lifecycle Gaps' }))
    await waitFor(() => expect(where()).toBe('/reports/gaps?lens=province&key=Qom'))
  })

  it('offers the breakdowns the server allows, and asks for the one chosen', async () => {
    const user = userEvent.setup()
    respond({ '/kpi/area': (p) => ({ ...areaPayload(p), breakdowns: ['province', 'region'] }) })
    renderAt('/reports/kpi/area', 'Contractor')
    const control = await screen.findByRole('group', { name: 'Breakdown' })
    expect(within(control).getAllByRole('button').map((b) => b.textContent))
      .toEqual(['Provinces', 'CRA regions'])
    await user.click(within(control).getByRole('button', { name: 'CRA regions' }))
    expect(api.get).toHaveBeenLastCalledWith('/kpi/area', { params: { breakdown: 'region' } })
    expect(await screen.findByRole('region', { name: 'Stages by CRA region' })).toBeInTheDocument()
  })

  it('jumps to any entity across the breakdowns', async () => {
    const user = userEvent.setup()
    renderAt('/reports/kpi/area', 'PM')
    await heading()
    await user.click(screen.getByRole('button', { name: 'Jump to' }))
    const dialog = await screen.findByRole('dialog', { name: 'Jump to' })
    await waitFor(() => expect(within(dialog).getByRole('region', { name: 'Regional managers' }))
      .toBeInTheDocument())
    await user.type(within(dialog).getByRole('searchbox', { name: 'Jump to' }), 'Fars')
    await user.click(within(within(dialog).getByRole('region', { name: 'CRA regions' }))
      .getByRole('button', { name: /Fars/ }))
    expect(await screen.findByRole('region', { name: 'Stages by CRA region' })).toBeInTheDocument()
    expect(await screen.findByRole('dialog')).toHaveTextContent('Main bottleneck')
  })
})

describe('Map', () => {
  it('embeds the coverage map unchanged', async () => {
    renderAt('/reports/kpi/map', 'Contractor')
    expect(await screen.findByText('coverage map')).toBeInTheDocument()
  })
})

describe("a contractor's area (UEP-38)", () => {
  it('counts assigned villages, not total', async () => {
    renderAt('/reports/kpi/area', 'Contractor')
    await screen.findByRole('region', { name: 'Stages by province' })
    expect(document.querySelector('.rp-header-note')).toHaveTextContent('5,210 assigned villages')
    expect(document.querySelector('.rp-header-note')).not.toHaveTextContent('total villages')
  })
})

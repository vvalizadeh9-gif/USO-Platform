// Daybook (UEP-43b): the tab shows what the server counted, every number opens
// the panel behind it, the filters stack in the URL, and the live button
// brings in new activity only when it is clicked.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../context/ToastContext'
import { drillPayload, feedPayload, summaryPayload } from './daybookFixture'

vi.mock('../../../api/client', () => ({ default: { get: vi.fn() } }))
vi.mock('../CoverageMap.jsx', () => ({ default: () => <div>coverage map</div> }))
const authUser = vi.hoisted(() => ({ current: { role: { name: 'PM' }, full_name: 'Pat PM' } }))
vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => globalThis.withSeededAccess({ user: authUser.current }),
}))

const api = (await import('../../../api/client')).default
const RolesPerformance = (await import('./RolesPerformance.jsx')).default

let summary
let feed
let newCount

function respond() {
  api.get.mockImplementation((path, config) => {
    const params = config?.params ?? {}
    if (path === '/kpi/daybook/summary') return Promise.resolve({ data: typeof summary === 'function' ? summary(params) : summary })
    if (path === '/kpi/daybook/feed') return Promise.resolve({ data: typeof feed === 'function' ? feed(params) : feed })
    if (path === '/kpi/daybook/feed/new') return Promise.resolve({ data: { count: newCount } })
    if (path === '/kpi/daybook/drill') return Promise.resolve({ data: drillPayload(params.metric === 'dt' ? 'sites' : 'villages') })
    if (path.endsWith('.xlsx')) return Promise.resolve({ data: new Blob(['x']), headers: {} })
    return Promise.resolve({ data: { options: {}, past: {}, labels: {}, selectable: false } })
  })
}

const calls = (path) => api.get.mock.calls.filter(([p]) => p === path)
const lastParams = (path) => calls(path).at(-1)[1].params

function Where() {
  const location = useLocation()
  return <output data-testid="where">{location.pathname + location.search}</output>
}

function renderAt(path, role = 'PM') {
  authUser.current = { role: { name: role }, full_name: 'Pat Person' }
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/reports/kpi/:tab" element={<><RolesPerformance /><Where /></>} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  )
}
const where = () => screen.getByTestId('where').textContent

beforeEach(() => {
  api.get.mockReset()
  summary = summaryPayload()
  feed = feedPayload()
  newCount = 0
  respond()
})
afterEach(() => vi.useRealTimers())

describe('the page', () => {
  it('draws the gauge, four tiles, the rows and the activity from the server', async () => {
    renderAt('/reports/kpi/daybook')
    const gauge = await screen.findByRole('progressbar')
    expect(gauge).toHaveAccessibleName(/^14:58, 77 percent of the period passed, 2 h left/)
    for (const name of ['DT done', 'Filed', 'ICT approved', 'CRA approved']) {
      expect(screen.getByRole('button', { name: new RegExp(`^${name}`), pressed: false })).toBeTruthy()
    }
    expect(screen.getByText('−35%')).toHaveAttribute('data-worse')
    expect(screen.getByText('+3')).not.toHaveAttribute('data-worse')
    expect(screen.getByRole('button', { name: 'Filter by Contractor PCOM' })).toBeTruthy()
    const list = await screen.findByRole('list')
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    expect(calls('/kpi/daybook/summary')[0][1].params).toEqual({ period: 'day', lens: 'contractor' })
  })

  it('shows a Friday gauge as the weekend', async () => {
    summary = summaryPayload({ gauge: { title: 'Friday · weekend', pct: null, left: '', ticks: [], fill: 0, from: '08:00', to: '17:00', weekend: true } })
    renderAt('/reports/kpi/daybook')
    expect(await screen.findByRole('progressbar', { name: 'Friday · weekend' })).toBeTruthy()
  })

  it('shows the empty state for a period before UEP recorded', async () => {
    summary = summaryPayload({ period: { ...summaryPayload().period, recorded: false }, rows: [], quiet: [], idle: [] })
    renderAt('/reports/kpi/daybook')
    expect(await screen.findByText(/did not record activity this early/)).toBeTruthy()
  })

  it('hides the contractor lens from a contractor and asks for province', async () => {
    summary = summaryPayload({ lens: 'province' })
    renderAt('/reports/kpi/daybook', 'Contractor')
    await screen.findByRole('progressbar')
    const group = screen.getByRole('group', { name: 'Group by' })
    expect(within(group).queryByRole('button', { name: 'Contractor' })).toBeNull()
    expect(calls('/kpi/daybook/summary')[0][1].params.lens).toBe('province')
    expect(screen.getByText('Your company')).toBeTruthy()
  })
})

describe('periods', () => {
  it('switches the period in the URL and asks again', async () => {
    const user = userEvent.setup()
    renderAt('/reports/kpi/daybook')
    await screen.findByRole('progressbar')
    await user.click(screen.getByRole('button', { name: 'Week' }))
    expect(where()).toBe('/reports/kpi/daybook?period=week')
    await waitFor(() => expect(lastParams('/kpi/daybook/summary').period).toBe('week'))
    await user.click(screen.getByRole('button', { name: 'Day' }))
    expect(where()).toBe('/reports/kpi/daybook')
  })

  it('steps to the previous period and cannot step past today', async () => {
    const user = userEvent.setup()
    renderAt('/reports/kpi/daybook')
    await screen.findByRole('progressbar')
    expect(screen.getByRole('button', { name: 'Next period' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Previous period' }))
    expect(where()).toBe('/reports/kpi/daybook?from=2026-12-01')
    await waitFor(() => expect(lastParams('/kpi/daybook/summary').from).toBe('2026-12-01'))
  })

  it('keeps a custom range in the URL and refuses an end before the start', async () => {
    renderAt('/reports/kpi/daybook?period=custom&from=2026-11-01&to=2026-11-20')
    await screen.findByRole('progressbar')
    expect(lastParams('/kpi/daybook/summary')).toMatchObject({ period: 'custom', from: '2026-11-01', to: '2026-11-20' })
    const before = calls('/kpi/daybook/summary').length
    const to = screen.getByLabelText('To')
    fireEvent.change(to, { target: { value: '2026-10-01' } })
    expect(await screen.findByRole('alert')).toHaveTextContent('End date is before the start date. Pick a later end date.')
    expect(to).toHaveAttribute('aria-invalid', 'true')
    // Nothing new was asked for the impossible range.
    expect(calls('/kpi/daybook/summary').slice(before).every(([, c]) => c.params.to !== '2026-10-01')).toBe(true)
  })
})

describe('filters', () => {
  it('a tile filters the activity list by type, and clearing shows all', async () => {
    const user = userEvent.setup()
    renderAt('/reports/kpi/daybook')
    await screen.findByRole('progressbar')
    await user.click(screen.getByRole('button', { name: /^ICT approved/, pressed: false }))
    expect(where()).toBe('/reports/kpi/daybook?type=ict')
    await waitFor(() => expect(lastParams('/kpi/daybook/feed').type).toBe('ict'))
    expect(await screen.findByText('ICT decisions only')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Show all activity types' }))
    expect(where()).toBe('/reports/kpi/daybook')
  })

  it('a row adds a chip, rows stack, and Clear all removes every chip', async () => {
    const user = userEvent.setup()
    renderAt('/reports/kpi/daybook')
    await screen.findByRole('progressbar')
    await user.click(screen.getByRole('button', { name: 'Filter by Contractor PCOM' }))
    expect(where()).toBe('/reports/kpi/daybook?contractor=PCOM')
    await waitFor(() => expect(lastParams('/kpi/daybook/feed').contractor).toBe('PCOM'))
    await user.click(screen.getByRole('button', { name: 'Province' }))
    expect(where()).toBe('/reports/kpi/daybook?lens=province&contractor=PCOM')
    await user.click(screen.getAllByRole('button', { name: /^Filter by Province/ })[0])
    expect(where()).toMatch(/province=/)
    expect(screen.getAllByRole('button', { name: 'Remove filter PCOM' })).toHaveLength(2)
    await user.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(where()).toBe('/reports/kpi/daybook?lens=province')
    expect(screen.getByText('All provinces · everyone')).toBeTruthy()
  })

  it('removes one chip with its own button', async () => {
    const user = userEvent.setup()
    renderAt('/reports/kpi/daybook?contractor=PCOM&province=Tehran')
    await screen.findByRole('progressbar')
    await user.click(screen.getByRole('button', { name: 'Remove filter Tehran' }))
    expect(where()).toBe('/reports/kpi/daybook?contractor=PCOM')
  })
})

describe('quiet rows', () => {
  it('shows who did nothing, what waits, and hides the idle behind a toggle', async () => {
    const user = userEvent.setup()
    renderAt('/reports/kpi/daybook')
    await screen.findByRole('progressbar')
    expect(screen.getByText(/No activity · 38 sites waiting DT · last action/)).toBeTruthy()
    expect(screen.queryByText('Old Co')).toBeNull()
    await user.click(screen.getByRole('button', { name: '+ 1 with no activity and nothing waiting' }))
    expect(screen.getByRole('button', { name: /Old Co/ })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Hide 1 with no activity and nothing waiting' }))
    expect(screen.queryByRole('button', { name: /Old Co/ })).toBeNull()
  })
})

describe('the activity list', () => {
  it('opens a letter into its villages', async () => {
    const user = userEvent.setup()
    renderAt('/reports/kpi/daybook')
    const letter = await screen.findByRole('button', { name: /^ICT approved, 3 villages/ })
    expect(letter).toHaveAttribute('aria-expanded', 'false')
    await user.click(letter)
    expect(letter).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('link', { name: 'V2' })).toHaveAttribute('href', '/filing/ict?village=2310437')
  })
})

describe('live', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }))

  it('counts what arrived every minute and inserts it only on click', async () => {
    renderAt('/reports/kpi/daybook')
    await screen.findByRole('progressbar')
    expect(screen.getByText('Live')).toBeTruthy()
    expect(screen.queryByText(/new activit/)).toBeNull()
    newCount = 3
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
    const button = await screen.findByRole('button', { name: /3 new activities/ })
    expect(lastParams('/kpi/daybook/feed/new').since).toBe('1764681600000:fi:9')
    // Polling only counts: the list was not asked for again.
    expect(calls('/kpi/daybook/feed')).toHaveLength(1)
    feed = feedPayload({ latest_key: '1764681700000:fi:10' })
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(button)
    await waitFor(() => expect(calls('/kpi/daybook/feed')).toHaveLength(2))
    await waitFor(() => expect(screen.queryByRole('button', { name: /new activities/ })).toBeNull())
  })

  it('does not poll on another period', async () => {
    renderAt('/reports/kpi/daybook?period=week')
    await screen.findByRole('progressbar')
    expect(screen.queryByText('Live')).toBeNull()
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000) })
    expect(calls('/kpi/daybook/feed/new')).toHaveLength(0)
  })
})

describe('every number opens its villages', () => {
  it('a tile figure opens the panel with the same filters, and exports the same query', async () => {
    const user = userEvent.setup()
    renderAt('/reports/kpi/daybook?province=Tehran')
    await screen.findByRole('progressbar')
    await user.click(screen.getByRole('button', { name: 'ICT approved: 8 villages. Show them' }))
    const panel = await screen.findByRole('dialog')
    expect(lastParams('/kpi/daybook/drill')).toEqual({ period: 'day', province: 'Tehran', metric: 'approved', authority: 'ICT' })
    expect(await within(panel).findByText('TH1001')).toBeTruthy()
    expect(within(panel).getByText(/Letter 1405\/2310 · by Hossein/)).toBeTruthy()
    expect(within(panel).queryByRole('group', { name: 'Count by' })).toBeNull()
    await user.click(within(panel).getByRole('button', { name: /Export/ }))
    await waitFor(() => expect(calls('/kpi/daybook/drill.xlsx')).toHaveLength(1))
    expect(calls('/kpi/daybook/drill.xlsx')[0][1].params).toEqual(lastParams('/kpi/daybook/drill'))
  })

  it('the numbers under a tile open their own authority', async () => {
    const user = userEvent.setup()
    renderAt('/reports/kpi/daybook')
    await screen.findByRole('progressbar')
    await user.click(screen.getByRole('button', { name: 'CRA filed: 6. Show them' }))
    await screen.findByRole('dialog')
    expect(lastParams('/kpi/daybook/drill')).toMatchObject({ metric: 'filed', authority: 'CRA' })
  })

  it('a row number opens that row as one more filter; an empty cell opens nothing', async () => {
    const user = userEvent.setup()
    renderAt('/reports/kpi/daybook')
    await screen.findByRole('progressbar')
    await user.click(screen.getByRole('button', { name: 'PCOM, DT done (sites): 7. Show them' }))
    await screen.findByRole('dialog')
    expect(lastParams('/kpi/daybook/drill')).toMatchObject({ metric: 'dt', contractor: 'PCOM' })
    expect(screen.queryByRole('button', { name: /^Kavosh, Rejected \(villages\)/ })).toBeNull()
    expect(screen.getByLabelText('Kavosh, Rejected (villages): none')).toBeTruthy()
  })

  it('the Excel button asks for the page query, lens and type included', async () => {
    const user = userEvent.setup()
    renderAt('/reports/kpi/daybook?period=week&type=dt&lens=province&region=Fars')
    await screen.findByRole('progressbar')
    await user.click(screen.getByRole('button', { name: 'Export' }))
    await waitFor(() => expect(calls('/kpi/daybook/export.xlsx')).toHaveLength(1))
    expect(calls('/kpi/daybook/export.xlsx')[0][1].params)
      .toEqual({ period: 'week', region: 'Fars', lens: 'province', type: 'dt' })
  })
})

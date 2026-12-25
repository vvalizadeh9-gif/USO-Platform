// UEP-73: the key numbers and the filter they set, the work cards, the Apps
// list, the top bar, every state, and the side panel behind each row.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../api/client', () => ({ default: { get: vi.fn() } }))

const auth = vi.hoisted(() => ({ current: null }))
vi.mock('../../context/AuthContext', () => ({ useAuth: () => globalThis.withSeededAccess(auth.current) }))

const home = vi.hoisted(() => ({ current: null }))
vi.mock('../../components/NotificationCenter', () => ({ default: () => null }))
vi.mock('../../shell/HomeData', () => ({ useHomeData: () => home.current }))

const download = vi.hoisted(() => ({ saveBlob: vi.fn() }))
vi.mock('../../lib/download', async (orig) => ({ ...(await orig()), saveBlob: download.saveBlob }))

const api = (await import('../../api/client')).default
const Home = (await import('../Home')).default

const t = (queue_key, short_label, url, over) => ({
  queue_key, short_label, url, unit: 'sites', holder: 'self',
  count: 0, late: 0, due_soon: 0, on_time: 0, no_date: 0,
  owners: [], owners_more: 0, owners_total: 0, ...over,
})

const GROUPS = [
  {
    key: 'drive_test', label: 'Drive test', tickets: [
      t('dt_assign', 'DT assignment', '/drive-test?tab=assign', { count: 24, late: 5, due_soon: 6, on_time: 13 }),
      t('hc_review', 'HC review', '/health-check?tab=checks&filter=to_decide', { count: 7, late: 1, on_time: 6 }),
      t('dt_with_contractors', 'DT with contractors', '/drive-test?tab=in-progress', { holder: 'others', count: 9, late: 2, on_time: 7 }),
    ],
  },
  {
    key: 'acceptance', label: 'Acceptance', tickets: [
      t('ict_pending', 'Pending ICT', '/filing?authority=ICT', { holder: 'others', unit: 'villages', count: 40, late: 10, no_date: 20, on_time: 10 }),
      t('mojri_tracker', 'Mojri tracker', '/submissions?view=follow-up', { holder: 'reminder', unit: 'days', count: 1, late: 1, mojri: { age_days: 9, stale: true, follow_up_days: 7 } }),
    ],
  },
  {
    key: 'plans', label: 'Plans', tickets: [
      t('plans_approve', 'Plan approvals', '/monthly-plan?tab=approvals', { unit: 'plans', count: 4, due_soon: 4 }),
    ],
  },
]

const DATA = {
  groups: GROUPS,
  totals: {
    todo: 35, todo_late: 6, todo_due_soon: 10, todo_on_time: 19, todo_no_date: 0,
    waiting: 49, waiting_late: 12, waiting_no_date: 20,
    done_this_week: 31, done_last_week: 40, todo_change_7d: -9,
  },
  plan: { pip: 300, delivered: 212, days_left: 4 },
  cpm_imported_at: '2026-11-24T08:00:00Z',
  generated_at: '2026-11-26T10:05:00Z',
  system: { status: 'normal', headline: 'All systems normal' },
  version: '2.4.0',
}

const ITEMS = {
  queue_key: 'dt_assign', label: 'DT assignment', unit: 'sites', url: '/drive-test?tab=assign', holder: 'self',
  total: 2, counts_by_status: { late: 1, due_soon: 1, on_time: 0, no_date: 0 }, group: 'none', groups: [],
  page: 1, size: 1000,
  items: [
    { id: '1', label: 'TEH-0101', site_id: 'TEH-0101', province: 'Tehran', holder_name: 'Arya', status: 'late', age_days: 30, sla_days: 14, due_at: null, url: '/explorer/sites/1' },
    { id: '2', label: 'FRS-0202', site_id: 'FRS-0202', province: 'Fars', holder_name: 'Pars', status: 'due_soon', age_days: 10, sla_days: 14, due_at: null, url: '/explorer/sites/2' },
  ],
}

function as(role, { data = DATA, access } = {}) {
  auth.current = { user: { first_name: 'Vahid', role: { name: role }, ...(access ? { access } : {}) } }
  home.current = { data, error: null, counts: {}, reload: vi.fn() }
}

const draw = () => render(<MemoryRouter><Home /></MemoryRouter>)
const overview = () => screen.getByRole('region', { name: 'Your numbers' })
const card = (name) => screen.getByRole('heading', { name }).closest('article')

beforeEach(() => {
  vi.clearAllMocks()
  api.get.mockImplementation((url) => {
    if (url.endsWith('/items')) return Promise.resolve({ data: ITEMS })
    if (url.endsWith('.xlsx')) return Promise.resolve({ data: new Blob(['x']), headers: { 'content-disposition': 'attachment; filename="UEP_DT-assignment_26-Nov-2026.xlsx"' } })
    return Promise.reject(new Error(`unexpected ${url}`))
  })
})

const number = (name) => within(overview()).getByRole('button', { name })
const row = (key) => document.querySelector(`[data-queue="${key}"]`)
const lateLabel = (el) => el.querySelector('.uh-late')

describe('the key numbers', () => {
  it('shows To do and its parts, and With others in its own box', async () => {
    as('PM')
    draw()
    expect(within(overview()).getAllByRole('button').map((b) => b.getAttribute('aria-label')))
      .toEqual(['6 Late', '10 Due soon', '19 On time', '35 To do', '49 With others'])
    expect(number('35 To do')).toHaveAttribute('aria-pressed', 'true')
    // The figures count up once, then rest on the value.
    await waitFor(() => expect(screen.getByTestId('todo-number')).toHaveTextContent('35'), { timeout: 2000 })
    await waitFor(() => expect(screen.getByTestId('waiting-number')).toHaveTextContent('49'), { timeout: 2000 })
  })

  it('adds No date only above zero, so the parts add up to To do', () => {
    as('PM', { data: { ...DATA, totals: { ...DATA.totals, todo: 38, todo_no_date: 3 } } })
    draw()
    expect(number('3 No date')).toBeInTheDocument()
  })

  it('shows the figures at once, with no count-up, when motion is reduced', () => {
    document.documentElement.dataset.uepMotion = 'reduce'
    try {
      as('PM')
      draw()
      expect(screen.getByTestId('todo-number')).toHaveTextContent('35')
    } finally {
      delete document.documentElement.dataset.uepMotion
    }
  })

  it('no longer shows Done this week, the change or the contractor PIP', () => {
    as('PM')
    draw()
    expect(screen.queryByText(/Done this week|vs 7 days ago|Contractor PIP this month/)).not.toBeInTheDocument()
  })

  it('says the CPM date and the update time in the footer', () => {
    as('PM')
    draw()
    expect(screen.getByTestId('footer-cpm')).toHaveTextContent('CPM data from 24 Nov')
    expect(screen.getByText(/^Updated /)).toBeInTheDocument()
  })
})

describe('filtering the cards', () => {
  it('a number filters every row to its part, and a second click clears it', () => {
    as('PM')
    draw()
    fireEvent.click(number('6 Late'))
    expect(number('6 Late')).toHaveAttribute('aria-pressed', 'true')
    expect(number('35 To do')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByTestId('filter-chip')).toHaveTextContent('Late only')
    expect(screen.getByTestId('count-dt_assign')).toHaveTextContent('5')
    // Rows someone else holds are not part of To do.
    expect(row('ict_pending')).toBeNull()
    expect(card('Monthly plan')).toHaveTextContent('Nothing late for you')
    fireEvent.click(number('6 Late'))
    expect(screen.queryByTestId('filter-chip')).not.toBeInTheDocument()
    expect(screen.getByTestId('count-dt_assign')).toHaveTextContent('24')
  })

  it('To do shows everything again', () => {
    as('PM')
    draw()
    fireEvent.click(number('10 Due soon'))
    expect(row('dt_assign')).toHaveTextContent('Due soon6')
    fireEvent.click(number('35 To do'))
    expect(screen.queryByTestId('filter-chip')).not.toBeInTheDocument()
    expect(row('ict_pending')).toBeInTheDocument()
  })

  it('With others shows those rows whole; Esc and the chip clear it', () => {
    as('PM')
    draw()
    fireEvent.click(number('49 With others'))
    expect(screen.getByTestId('count-ict_pending')).toHaveTextContent('40')
    expect(row('dt_assign')).toBeNull()
    expect(card('Monthly plan')).toHaveTextContent('Nothing with others')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByTestId('filter-chip')).not.toBeInTheDocument()
    fireEvent.click(number('19 On time'))
    fireEvent.click(screen.getByTestId('filter-chip'))
    expect(screen.queryByTestId('filter-chip')).not.toBeInTheDocument()
  })
})

describe('a work card', () => {
  it('lists its own rows, then Waiting on others, and links to its app', () => {
    as('PM')
    draw()
    const dt = card('Drive test')
    expect(within(dt).getAllByRole('button').map((b) => b.dataset.queue)).toEqual(['dt_assign', 'hc_review', 'dt_with_contractors'])
    expect(within(dt).getByTestId('waiting-drive_test')).toHaveTextContent('Waiting on others')
    expect(within(dt).getByText('31 to do')).toBeInTheDocument()
    expect(within(dt).getByRole('link', { name: 'Open Drive test' })).toHaveAttribute('href')
  })

  it('takes its name from the app registry: Plans reads Monthly plan', () => {
    as('PM')
    draw()
    expect(card('Monthly plan')).toHaveAttribute('data-card', 'plans')
    expect(screen.queryByRole('heading', { name: 'Plans' })).not.toBeInTheDocument()
  })

  it('is red only for the viewer’s own late work', () => {
    as('PM')
    draw()
    expect(lateLabel(row('dt_assign'))).toHaveTextContent('5 late')
    expect(row('dt_with_contractors')).toHaveTextContent('2 late')
    expect(lateLabel(row('dt_with_contractors'))).toBeNull()
    expect(lateLabel(row('ict_pending'))).toBeNull()
    expect(row('plans_approve')).toHaveTextContent('Plan approvalsOn time4')
  })

  it('says who it waits on when nothing in it is the viewer’s', () => {
    const waiting = (key) => ({ ...GROUPS.find((g) => g.key === key) })
    const others = (g) => ({ ...g, tickets: g.tickets.filter((x) => x.holder === 'others') })
    as('PM', { data: { ...DATA, groups: [others(waiting('drive_test')), others(waiting('acceptance'))] } })
    draw()
    expect(card('Acceptance')).toHaveTextContent('AcceptanceWaiting on ICT and CRA')
    expect(card('Drive test')).toHaveTextContent('Drive testWaiting on others')
    // One kind of row only: no sub-heading.
    expect(screen.queryByTestId('waiting-drive_test')).not.toBeInTheDocument()
  })

  it('shows every live queue: six rows share the height, one row says so', () => {
    const six = Array.from({ length: 6 }, (_, i) => t(`q${i}`, `Queue ${i}`, '/drive-test?tab=review', { count: 9999, on_time: 9999 }))
    as('PM', { data: { ...DATA, groups: [{ key: 'drive_test', label: 'Drive test', tickets: six }, GROUPS[2]] } })
    draw()
    expect(within(card('Drive test')).getAllByRole('button')).toHaveLength(6)
    expect(card('Drive test').style.getPropertyValue('--rows')).toBe('6')
    expect(screen.getByTestId('count-q5')).toHaveTextContent('9,999')
    expect(card('Monthly plan')).toHaveTextContent('Nothing else is waiting')
  })

  it.each([1, 2, 3])('shares the width among %i cards', (n) => {
    as('PM', { data: { ...DATA, groups: GROUPS.slice(0, n) } })
    draw()
    expect(card('Drive test').parentElement.style.getPropertyValue('--cards')).toBe(String(n))
  })

  it('shows the Mojri tracker as days, late when stale, outside every count', () => {
    as('PM')
    draw()
    expect(screen.getByTestId('count-mojri_tracker')).toHaveTextContent(/^9$/)
    expect(lateLabel(row('mojri_tracker'))).toHaveTextContent('Late, upload is 9 days old')
    expect(card('Acceptance')).toHaveTextContent('Waiting on ICT and CRA')
  })
})

describe('the Apps list', () => {
  const entry = (id) => screen.getByRole('complementary', { name: 'Apps' }).querySelector(`[data-app="${id}"]`)

  it('is one flat list of links with a short description each', () => {
    as('PM')
    draw()
    const apps = within(screen.getByRole('complementary', { name: 'Apps' }))
    expect(apps.queryAllByRole('button')).toHaveLength(0)
    expect(entry('drive-test')).toHaveTextContent('Health checks and tests')
    expect(entry('monthly-plan')).toHaveTextContent('Monthly planInternal and contractor PIP')
  })

  it('says the same late as the card, own work only', () => {
    as('PM')
    draw()
    const own = GROUPS[0].tickets.filter((x) => x.holder === 'self').reduce((n, x) => n + x.late, 0)
    expect(lateLabel(entry('drive-test'))).toHaveTextContent(`${own} late`)
    expect(lateLabel(entry('acceptance'))).toBeNull()
    expect(lateLabel(entry('monthly-plan'))).toBeNull()
  })
})

describe('the top bar', () => {
  it('exports the To do summary, for a user who may export', async () => {
    as('PM')
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'Export to Excel' }))
    await waitFor(() => expect(download.saveBlob).toHaveBeenCalled())
    expect(api.get).toHaveBeenCalledWith('/me/home/export.xlsx', {
      params: { panel: 'summary', title: 'To do', queues: 'dt_assign,hc_review,plans_approve' }, responseType: 'blob',
    })
  })

  it('has no Export without the exports feature', () => {
    as('PM', { access: { features: { explorer: 'view' }, hidden_in_menus: [], landing: 'standard' } })
    draw()
    expect(screen.queryByRole('button', { name: 'Export to Excel' })).not.toBeInTheDocument()
  })

  it('keeps the band at rest after the first page of the tab, so it needs no pause button', () => {
    as('PM')
    const { container } = draw()
    expect(container.querySelector('.uep-band-waves')).toHaveClass('is-still')
    expect(screen.queryByRole('button', { name: /background motion/ })).toBeNull()
  })
})

describe('the states', () => {
  const state = (over) => { as('PM'); home.current = { ...home.current, data: null, ...over } }

  it('loading: says so, and draws grey cards', () => {
    state({})
    draw()
    expect(screen.getByTestId('overview-skeleton')).toHaveTextContent('Getting your numbers')
    expect(screen.getByTestId('cards-skeleton')).toBeInTheDocument()
  })

  it('failed: one alert, and Retry loads again', () => {
    state({ error: 'failed' })
    draw()
    expect(screen.getByRole('alert')).toHaveTextContent("Your work didn't load")
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(home.current.reload).toHaveBeenCalled()
  })

  it('no access: a way to the start page, and no numbers', () => {
    state({ error: 'forbidden' })
    draw()
    expect(screen.getByRole('link', { name: 'Go to your start page' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Your numbers' })).not.toBeInTheDocument()
  })

  it('all caught up', () => {
    as('PM', { data: { ...DATA, groups: [], totals: { todo: 0, waiting: 0 } } })
    draw()
    expect(number('0 To do')).toBeInTheDocument()
    expect(screen.getByText("You're all caught up")).toBeInTheDocument()
  })
})

describe('the right-side panel', () => {
  it('a row opens its list; Esc closes it and refocuses the row', async () => {
    as('PM')
    draw()
    const opener = row('dt_assign')
    opener.focus()
    fireEvent.click(opener)
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { level: 2 })).toHaveTextContent('DT assignment24 sites')
    expect(await within(dialog).findByText('TEH-0101')).toBeInTheDocument()
    expect(api.get).toHaveBeenCalledWith('/me/queues/dt_assign/items', { params: { status: 'all', q: '', group: 'none', size: 1000 } })
    fireEvent.keyDown(dialog, { key: 'Escape' })
    // It slides out first, as every side panel does.
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(document.activeElement).toBe(opener)
  })

  it('a row opens its list, filtered to the status the cards show', async () => {
    as('PM')
    draw()
    fireEvent.click(number('6 Late'))
    fireEvent.click(card('Drive test').querySelector('[data-queue="dt_assign"]'))
    const dialog = await screen.findByRole('dialog')
    await within(dialog).findByText('TEH-0101')
    expect(within(dialog).getByRole('button', { name: /^Late/, pressed: true })).toBeInTheDocument()
    expect(api.get).toHaveBeenCalledWith('/me/queues/dt_assign/items', expect.objectContaining({ params: expect.objectContaining({ status: 'late' }) }))
  })

  it('filters, searches and groups through the server', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    as('PM')
    draw()
    fireEvent.click(card('Drive test').querySelector('[data-queue="dt_assign"]'))
    const dialog = screen.getByRole('dialog')
    await within(dialog).findByText('TEH-0101')
    fireEvent.click(within(dialog).getByRole('button', { name: /^Due soon/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Province' }))
    fireEvent.change(within(dialog).getByRole('searchbox', { name: 'Find in this list' }), { target: { value: 'teh' } })
    await act(async () => { vi.advanceTimersByTime(300) })
    await waitFor(() => expect(api.get).toHaveBeenLastCalledWith('/me/queues/dt_assign/items', {
      params: { status: 'due_soon', q: 'teh', group: 'province', size: 1000 },
    }))
    vi.useRealTimers()
  })

  it('exports the whole filtered list as the server names it', async () => {
    as('PM')
    draw()
    fireEvent.click(card('Drive test').querySelector('[data-queue="dt_assign"]'))
    const dialog = screen.getByRole('dialog')
    await within(dialog).findByText('TEH-0101')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Export to Excel' }))
    await waitFor(() => expect(download.saveBlob).toHaveBeenCalled())
    expect(api.get).toHaveBeenCalledWith('/me/queues/dt_assign/export.xlsx', {
      params: { status: 'all', q: '', group: 'none' }, responseType: 'blob',
    })
    expect(download.saveBlob.mock.calls[0][1]).toBe('UEP_DT-assignment_26-Nov-2026.xlsx')
  })

  it('hides Export without the exports feature', async () => {
    as('PM', { access: { features: { explorer: 'view' }, hidden_in_menus: [], landing: 'standard' } })
    draw()
    fireEvent.click(card('Drive test').querySelector('[data-queue="dt_assign"]'))
    const dialog = screen.getByRole('dialog')
    await within(dialog).findByText('TEH-0101')
    expect(within(dialog).queryByRole('button', { name: 'Export to Excel' })).not.toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: /Open in Drive test/ })).toBeInTheDocument()
  })
})

describe("a contractor's list (UEP-38)", () => {
  const OWN = {
    ...ITEMS,
    due_soon_days: 1,
    counts_by_status: { late: 1, due_soon: 0, on_time: 1, no_date: 0 },
    items: [{
      id: '1', label: 'TEH-0101', site_id: 'TEH-0101', province: 'تهران', holder_name: 'Arya', contractor: 'Arya',
      villages: 3, status: 'on_time', age_days: 0, sla_days: 2, due_at: null, url: '/explorer/sites/1',
    }],
    total: 1,
  }

  async function openList(role, body) {
    api.get.mockImplementation(() => Promise.resolve({ data: body }))
    as(role)
    draw()
    fireEvent.click(card('Drive test').querySelector('[data-queue="dt_assign"]'))
    const dialog = screen.getByRole('dialog')
    await within(dialog).findByText('TEH-0101')
    return within(dialog)
  }

  it('has no grouping and no contractor name, and chips that follow the SLA', async () => {
    const dialog = await openList('Contractor', OWN)
    expect(dialog.queryByRole('group', { name: 'Group by' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog')).not.toHaveTextContent('Arya')
    expect(screen.getByRole('dialog')).toHaveTextContent('Tehran · 3 villages')
    expect(screen.getByRole('dialog')).toHaveTextContent('0 of 2 days')
    expect(dialog.getByRole('searchbox', { name: 'Find in this list' }))
      .toHaveAttribute('placeholder', 'Find a site or village')
    expect(dialog.getByRole('button', { name: /^Due soon \(1 day or less left\)/ })).toBeInTheDocument()
    expect(dialog.getByRole('button', { name: /^Late/ })).toBeInTheDocument()
    expect(dialog.queryByRole('button', { name: /^Due soon \d/ })).not.toBeInTheDocument()
  })

  it('leaves the staff list as it was', async () => {
    const dialog = await openList('PM', ITEMS)
    expect(dialog.getByRole('group', { name: 'Group by' })).toBeInTheDocument()
    expect(dialog.getByRole('searchbox', { name: 'Find in this list' }))
      .toHaveAttribute('placeholder', 'Find a site, village or contractor')
    expect(dialog.getByRole('button', { name: /^Due soon/ })).toBeInTheDocument()
  })
})

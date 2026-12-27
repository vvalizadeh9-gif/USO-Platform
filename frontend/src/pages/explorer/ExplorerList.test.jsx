// Explorer's list in its frame (UEP-81): the search and filters in the address,
// the table and its rows, the ticked sites, and what does not play again.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FILTER_OPTIONS, siteRow, siteVillages, sitesPage } from './fixtures'

const auth = vi.hoisted(() => ({ role: 'PM' }))
vi.mock('../../api/client', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ ...globalThis.withSeededAccess({ user: { role: { name: auth.role } } }), logout: vi.fn() }) }))
vi.mock('../../components/NotificationCenter', () => ({ default: () => null }))
vi.mock('../../shell/HomeData', () => ({ useHomeData: () => ({ data: null, error: null }) }))

const api = (await import('../../api/client')).default
const ExplorerFrame = (await import('./ExplorerFrame')).default
const ExplorerList = (await import('./ExplorerList')).default
const { forgetList } = await import('./listModel')
const { ToastProvider } = await import('../../context/ToastContext')

// IntersectionObserver, driven by the test: `reachEnd()` says the end is in view.
let observed = []
class FakeObserver {
  constructor(callback) { this.callback = callback }
  observe() { observed.push(this) }
  disconnect() { observed = observed.filter((o) => o !== this) }
}
const reachEnd = () => act(async () => observed.forEach((o) => o.callback([{ isIntersecting: true }])))

const listCalls = () => api.get.mock.calls.filter(([url, config]) => url === '/explorer/sites' && config.params.limit > 1)
const lastAsked = () => listCalls().at(-1)[1].params

let page
beforeEach(() => {
  vi.clearAllMocks()
  forgetList()
  auth.role = 'PM'
  observed = []
  window.IntersectionObserver = FakeObserver
  page = (p) => sitesPage({ total: 120, limit: p.limit, cursor: p.cursor, q: p.q })
  api.get.mockImplementation((url, config) => {
    if (url === '/explorer/sites') return Promise.resolve({ data: page(config.params) })
    if (url === '/explorer/sites/filters') return Promise.resolve({ data: FILTER_OPTIONS })
    if (/\/explorer\/sites\/\d+\/villages$/.test(url)) return Promise.resolve({ data: siteVillages(3) })
    if (url === '/explorer/sites/export') return Promise.resolve({ data: new Blob(['x']), headers: {} })
    return Promise.resolve({ data: [] })
  })
})
afterEach(() => { delete window.IntersectionObserver })

function Where() {
  const { pathname, search } = useLocation()
  return <output data-testid="where">{pathname + search}</output>
}
const where = () => screen.getByTestId('where').textContent

function SiteStub() {
  const navigate = useNavigate()
  return <button type="button" onClick={() => navigate(-1)}>Back to the list</button>
}

async function draw(path = '/explorer') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <Routes>
          <Route path="/explorer" element={<ExplorerFrame />}>
            <Route index element={<ExplorerList />} />
            <Route path="sites/:id" element={<SiteStub />} />
          </Route>
        </Routes>
        <Where />
      </ToastProvider>
    </MemoryRouter>,
  )
  await act(async () => {})
}

const search = () => screen.getByRole('textbox', { name: /^Search by/ })
const siteLinks = () => [...document.querySelectorAll('.xp-site')]
const heads = () => screen.getAllByRole('columnheader').map((h) => h.textContent).filter(Boolean)
const openFilters = (user) => user.click(screen.getByRole('button', { name: /^Filters/ }))
const lateOnly = () => screen.getByRole('switch', { name: 'Late only' })
/** Into one category, then one press on the choice. */
async function choose(user, category, choice) {
  await user.click(screen.getByRole('button', { name: `${category}: All` }))
  await user.click(screen.getByRole('button', { name: choice }))
}
const table = () => document.querySelector('.xp-table')

describe('the table', () => {
  it('has a count, 50 sites and seven columns', async () => {
    await draw()
    expect(screen.getByRole('heading', { level: 1, name: 'Explorer' })).toBeInTheDocument()
    expect(screen.getByText('120 sites')).toBeInTheDocument()
    expect(siteLinks()).toHaveLength(50)
    expect(heads()).toEqual(['Site', 'Province', 'Villages', 'Technology', 'Site contractor', 'DT contractor', 'Stage'])
  })

  it('has no DT contractor for a contractor', async () => {
    auth.role = 'Contractor'
    await draw()
    expect(heads()).toEqual(['Site', 'Province', 'Villages', 'Technology', 'Site contractor', 'Stage'])
    await openFilters(userEvent.setup())
    expect(screen.getByRole('button', { name: 'Province: All' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^DT contractor: / })).toBeNull()
  })

  it('says the stage in words, and how late it is', async () => {
    page = () => ({ items: [siteRow(1, { stage: 'dt_done', stage_late: true, stage_days: 10, stage_late_days: 3 }), siteRow(2, { stage: 'done', stage_late: false })], total: 2, next_cursor: null })
    await draw()
    expect(document.querySelector('.xp-stage.is-late')).toHaveTextContent('Drive test')
    expect(screen.getByText('Late')).toHaveAttribute('title', expect.stringContaining('3 days'))
    expect(document.querySelector('.xp-stage.is-done')).toHaveTextContent('Accepted')
  })

  it('opens the site from its row, not from its controls', async () => {
    const user = userEvent.setup()
    await draw()
    await user.click(screen.getByRole('checkbox', { name: 'Select W4002' }))
    expect(where()).toBe('/explorer')
    await user.click(siteLinks()[1].closest('tr').lastElementChild)
    expect(where()).toBe('/explorer/sites/2')
  })

  it('opens the villages of one site at a time, read once', async () => {
    const user = userEvent.setup()
    await draw()
    const [first, second] = [/villages? of W4001/, /villages? of W4002/].map((name) => screen.getByRole('button', { name }))
    await user.click(first)
    expect(within(screen.getByRole('group', { name: 'Villages of W4001' })).getAllByRole('link')).toHaveLength(3)
    await user.click(second)
    expect(screen.queryByRole('group', { name: 'Villages of W4001' })).toBeNull()
    await user.click(first)
    expect(api.get.mock.calls.filter(([url]) => url.endsWith('/1/villages'))).toHaveLength(1)
  })

  it('sorts by a head, both ways, in the address', async () => {
    const user = userEvent.setup()
    await draw()
    await user.click(screen.getByRole('button', { name: 'Stage' }))
    expect(where()).toBe('/explorer?sort=stage')
    await user.click(screen.getByRole('button', { name: 'Stage' }))
    expect(where()).toBe('/explorer?sort=stage&dir=desc')
    expect(screen.getByRole('columnheader', { name: 'Stage' })).toHaveAttribute('aria-sort', 'descending')
  })

  it('walks through the sites with the arrow keys', async () => {
    const user = userEvent.setup()
    await draw()
    siteLinks()[0].focus()
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowUp}')
    expect(siteLinks()[1]).toHaveFocus()
  })
})

describe('search and filters', () => {
  it('searches after typing stops, and shows the village it found', async () => {
    const user = userEvent.setup()
    page = (p) => (p.q ? { items: [siteRow(7, { village_match: { code: 'V10232', name: 'ده نو', more: 2 } })], total: 1, next_cursor: null } : sitesPage({ total: 120, limit: p.limit }))
    await draw()
    await user.type(search(), 'V102')
    await waitFor(() => expect(where()).toBe('/explorer?q=V102'))
    expect(await screen.findByText('1 of 120 sites')).toBeInTheDocument()
    const found = screen.getByRole('group', { name: 'Villages of W4007' })
    expect(found).toHaveTextContent('and 2 more')
    expect(within(found).getByRole('link')).toHaveAttribute('href', '/explorer/sites/7?village=V10232')
    expect(document.querySelector('mark')).toHaveTextContent('V102')
    await user.click(screen.getByRole('button', { name: 'Clear the search' }))
    expect(where()).toBe('/explorer')
  })

  it('takes the keyboard with / and Ctrl K', async () => {
    await draw()
    fireEvent.keyDown(document.body, { key: '/' })
    expect(search()).toHaveFocus()
    search().blur()
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true })
    expect(search()).toHaveFocus()
  })

  it('filters by stage and late, and clears both', async () => {
    const user = userEvent.setup()
    await draw()
    await openFilters(user)
    await choose(user, 'Stage', 'Assignment')
    await user.click(lateOnly())
    expect(screen.getByRole('button', { name: 'Filters: Assignment, Late only' })).toBeInTheDocument()
    expect(where()).toBe('/explorer?stage=assigned&late=true')
    expect(lastAsked()).toMatchObject({ stage: 'assigned', late: 'true' })
    await user.click(screen.getByRole('button', { name: 'Clear search and filters' }))
    expect(where()).toBe('/explorer')
  })

  it('says when nothing matches, and when the list did not load', async () => {
    page = (p) => (p.q ? { items: [], total: 0, next_cursor: null } : sitesPage({ total: 120, limit: p.limit }))
    await draw('/explorer?q=zz')
    expect(screen.getByText('No sites match')).toBeInTheDocument()
    api.get.mockImplementationOnce(() => Promise.reject({ response: { status: 500 } }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear search and filters' })[0])
    await act(async () => {})
    fireEvent.click(await screen.findByRole('button', { name: /again|Retry/i }))
    await act(async () => {})
    expect(siteLinks()).toHaveLength(50)
  })

  it('opens an old link by province and contractor', async () => {
    await draw('/explorer?province_id=1&contractor_id=5')
    expect(where()).toBe('/explorer?province=1&dt_contractor=5')
  })
})

describe('ticked sites and export', () => {
  beforeEach(() => {
    globalThis.URL.createObjectURL = vi.fn(() => 'blob:x')
    globalThis.URL.revokeObjectURL = vi.fn()
  })
  const exported = () => api.get.mock.calls.find(([url]) => url === '/explorer/sites/export')[1].params

  it('exports and copies the ticked sites', async () => {
    const user = userEvent.setup()
    await draw()
    await user.click(screen.getByRole('checkbox', { name: 'Select W4001' }))
    await user.click(screen.getByRole('checkbox', { name: 'Select W4003' }))
    const bar = within(screen.getByRole('region', { name: 'Selected sites' }))
    expect(bar.getByText('2 selected')).toBeInTheDocument()
    await user.click(bar.getByRole('button', { name: 'Copy IDs' }))
    expect(await navigator.clipboard.readText()).toBe('W4001\nW4003')
    await user.click(bar.getByRole('button', { name: 'Export' }))
    expect(exported()).toMatchObject({ ids: [1, 3] })
    await user.click(bar.getByRole('button', { name: 'Clear the selection' }))
    expect(screen.queryByRole('region', { name: 'Selected sites' })).toBeNull()
  })

  it('ticks every loaded site, and none after a filter', async () => {
    const user = userEvent.setup()
    await draw()
    await user.click(screen.getByRole('checkbox', { name: 'Select all loaded sites' }))
    expect(screen.getByText('50 selected')).toBeInTheDocument()
    await openFilters(user)
    await user.click(lateOnly())
    expect(screen.queryByRole('region', { name: 'Selected sites' })).toBeNull()
  })

  it('exports the list as it is filtered from the top bar', async () => {
    const user = userEvent.setup()
    await draw('/explorer?stage=assigned')
    await user.click(screen.getByRole('button', { name: 'Export' }))
    expect(exported()).toMatchObject({ stage: 'assigned' })
  })
})

describe('the frame', () => {
  it('opens your recent actions', async () => {
    const user = userEvent.setup()
    await draw()
    await user.click(screen.getByRole('button', { name: 'Your recent actions' }))
    expect(where()).toBe('/explorer?view=history')
    expect(screen.getByRole('dialog')).toHaveTextContent('Your recent actions')
  })
})

describe('more sites, and coming back', () => {
  it('adds the next page at the end', async () => {
    await draw()
    await reachEnd()
    expect(siteLinks()).toHaveLength(100)
    expect(lastAsked().cursor).toBeTruthy()
  })

  it('comes back to the same rows without reading or arriving again', async () => {
    const user = userEvent.setup()
    await draw()
    expect(table()).toHaveClass('is-arriving')
    await reachEnd()
    fireEvent.scroll(table(), { target: { scrollTop: 640 } })
    const reads = listCalls().length
    await user.click(siteLinks()[60])
    await user.click(screen.getByRole('button', { name: 'Back to the list' }))
    expect(siteLinks()).toHaveLength(100)
    expect(table().scrollTop).toBe(640)
    expect(table()).not.toHaveClass('is-arriving')
    expect(listCalls()).toHaveLength(reads)
  })

  it('keeps the rows on screen while a filter loads', async () => {
    const user = userEvent.setup()
    await draw()
    const node = table()
    await openFilters(user)
    api.get.mockImplementation(() => new Promise(() => {}))
    await user.click(lateOnly())
    expect(siteLinks()).toHaveLength(50)
    expect(table()).toBe(node)
    expect(table()).toHaveAttribute('aria-busy', 'true')
  })
})

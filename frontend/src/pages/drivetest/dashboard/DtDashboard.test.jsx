// The Drive test dashboard (UEP-74): the interactions that fail quietly. The
// numbers are tested in model.test.js.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { dtxDashboard, dtxDrill, dtxFor } from '../../../../e2e/dtxFixtures.js'

vi.mock('../../../api/client', () => ({ default: { get: vi.fn() } }))
vi.mock('../../../context/ToastContext', () => ({ useToast: () => ({ error: vi.fn() }) }))
vi.mock('../../../components/pageMode', () => ({ useFillPage: () => {} }))
vi.mock('../../../components/NotificationCenter', () => ({ default: () => null }))
vi.mock('../../../lib/download', () => ({ saveBlob: vi.fn(), filenameFrom: () => 'sites.xlsx', describeBlobError: vi.fn() }))
const authUser = vi.hoisted(() => ({ current: null }))
vi.mock('../../../context/AuthContext', () => ({ useAuth: () => ({ user: authUser.current, logout: vi.fn() }) }))

const api = (await import('../../../api/client')).default
const { saveBlob } = await import('../../../lib/download')
const DtDashboard = (await import('./DtDashboard.jsx')).default

const PM = { role: { name: 'PM' }, full_name: 'Pat Morgan', access: { features: { exports: 'view' } } }
const PAGE = '/drive-test/dashboard'
const DRILL = `${PAGE}/drill`

let change
let broken
function answer(path, { params } = {}) {
  if (broken) return Promise.reject(new Error('down'))
  if (path === PAGE) return Promise.resolve({ data: change(dtxFor(`/?${new URLSearchParams(params)}`, authUser.current)) })
  if (path === DRILL) return Promise.resolve({ data: dtxDrill })
  return Promise.resolve({ data: path.endsWith('export') ? new Blob() : [], headers: {} })
}
const lastParams = (path) => api.get.mock.calls.filter(([p]) => p === path).at(-1)[1].params

async function renderPage(url = '/reports/drive-test') {
  render(<MemoryRouter initialEntries={[url]}><DtDashboard /></MemoryRouter>)
  await screen.findByTestId('dt-dashboard')
}
function choose(field, option) {
  if (!screen.queryByRole('dialog', { name: 'Filters' })) fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${field}:`) }))
  fireEvent.click(screen.getByRole('button', { name: option }))
}
const button = (name) => screen.getByRole('button', { name })
const heading = (name) => screen.findByRole('heading', { name })
const strip = () => document.querySelector('.db-strip')
const tab = (name) => screen.getByRole('tab', { name })

beforeEach(() => {
  change = (data) => data
  broken = false
  authUser.current = PM
  api.get.mockReset()
  api.get.mockImplementation(answer)
  saveBlob.mockReset()
})

describe('DtDashboard', () => {
  it('counts sites on the totals whatever the page counts in, and has no plan for villages', async () => {
    await renderPage()
    expect(screen.getByText('Data of 18 Azar, 08:00')).toBeInTheDocument()
    expect(screen.getByText('Plan')).toBeInTheDocument()
    expect(strip()).toHaveTextContent('Azar 140547 behind82 of 129 planned by todayAt this pace 137 of 215')
    fireEvent.click(button('Villages'))
    expect(screen.getByTestId('total-pending')).toHaveAccessibleName('Pending: 793 sites, 1,824 villages, 14% of tested. Show details')
    expect(screen.queryByText('Plan')).toBeNull()
    expect(strip()).toHaveTextContent('189 drive-tested. The plan is counted in sites')
  })

  it('opens Not started from its total', async () => {
    await renderPage()
    fireEvent.click(screen.getByTestId('total-ns'))
    const panel = await screen.findByRole('dialog', { name: 'Not started' })
    expect(lastParams(DRILL)).toEqual({ root: 'pending', f: ['state:ns'] })
    expect(within(panel).getByRole('link', { name: 'Open site list' })).toHaveAttribute('href', '/drive-test/sites?bucket=not_started')
  })

  it('drills, steps back, and exports exactly that selection', async () => {
    await renderPage()
    const total = screen.getByTestId('total-pending')
    total.focus()
    fireEvent.click(total)
    const panel = screen.getByRole('dialog')
    // The waiting time is only read: its rows open nothing.
    expect(await within(panel).findByText('Up to 1 week')).toBeInTheDocument()
    expect(within(panel).queryByRole('button', { name: /^Up to 1 week/ })).toBeNull()
    fireEvent.click(within(panel).getByRole('button', { name: /^Problematic/ }))
    expect(await screen.findByRole('dialog', { name: 'Problematic' })).toBeInTheDocument()
    fireEvent.click(within(panel).getByRole('button', { name: 'Export' }))
    await waitFor(() => expect(saveBlob).toHaveBeenCalled())
    expect(lastParams(`${DRILL}/export`)).toEqual({ root: 'pending', f: ['state:pr'] })
    fireEvent.click(within(within(panel).getByRole('navigation', { name: 'Path' })).getByRole('button', { name: 'Pending' }))
    await waitFor(() => expect(lastParams(DRILL).f).toEqual([]))
    fireEvent.keyDown(panel.querySelector('button'), { key: 'Escape' })
    await waitFor(() => expect(total).toHaveFocus())
  })

  it('names the sites first, then the provinces, and opens one for whoever may use Explorer', async () => {
    authUser.current = { ...PM, role: { name: 'Contractor' }, access: { features: { explorer: 'view' } } }
    await renderPage()
    fireEvent.click(screen.getByTestId('total-pending'))
    const panel = within(await screen.findByRole('dialog', { name: 'Pending' }))
    expect(await panel.findByRole('link', { name: 'KR1040 Kerman 214 days' })).toHaveAttribute('href', '/explorer/sites/700')
    expect(panel.getAllByRole('heading', { level: 3 }).slice(0, 2).map((h) => h.textContent)).toEqual(['Site IDs', 'By province'])
    expect(panel.getAllByRole('listitem')).toHaveLength(8)
    fireEvent.click(panel.getByRole('button', { name: 'Show 92 more' }))
    expect(panel.getAllByRole('listitem')).toHaveLength(100)
    expect(panel.getByText('The 100 longest waiting of 793 sites.')).toBeInTheDocument()
  })

  it('names the sites without a link for a person who has no Explorer', async () => {
    await renderPage()
    fireEvent.click(screen.getByTestId('total-pending'))
    const list = within(await screen.findByRole('list', { name: 'Site IDs' }))
    expect(list.getByText('KR1040')).toBeInTheDocument()
    expect(list.queryByRole('link')).toBeNull()
  })

  it('steps the months with the arrow keys and opens the sites of one', async () => {
    await renderPage()
    expect(strip()).toHaveAccessibleName('Status of Azar 1405')
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' })
    expect(strip()).toHaveAccessibleName('Status of Aban 1405')
    expect(strip()).toHaveTextContent('190 of 210 planned')
    fireEvent.click(within(strip()).getByRole('button', { name: /^DT/ }))
    await screen.findByRole('dialog', { name: 'Tested in Aban 1405' })
    expect(lastParams(DRILL)).toEqual({ root: 'dtdone', f: ['dt_month:1405-08'] })
    fireEvent.keyDown(screen.getByRole('dialog').querySelector('button'), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    fireEvent.click(within(strip()).getByRole('button', { name: /^On air/ }))
    const panel = await screen.findByRole('dialog', { name: 'On air in Aban 1405' })
    expect(lastParams(DRILL)).toEqual({ root: 'onair', f: ['on_air_month:1405-08'] })
    // The site list cannot cut by that month, so there is no link to a longer one.
    expect(within(panel).queryByRole('link', { name: 'Open site list' })).toBeNull()
    // What was pending at the end of a closed month is not what is pending now.
    expect(within(strip()).queryByRole('button', { name: /^Close/ })).toBeNull()
  })

  it('shows the plan of a month that has not started', async () => {
    await renderPage()
    fireEvent.click(button(/^Dey 1405\./))
    expect(strip()).toHaveTextContent('Dey 1405220 drive tests planned')
    expect(within(strip()).queryByRole('button')).toBeNull()
  })

  it('writes the distance from the plan on the chosen month only', async () => {
    await renderPage()
    expect(document.querySelectorAll('.db-pair b')).toHaveLength(1)
    expect(button(/^Azar 1405\./)).toHaveTextContent('−47')
    expect(button(/^Aban 1405\./)).toHaveAccessibleName(/20 missed/)
  })

  it('changes only the card whose tab is pressed, also by keyboard', async () => {
    await renderPage()
    const month = button(/^Azar 1405\./)
    fireEvent.click(tab('Ongoing 389'))
    expect(button(/^Azar 1405\./)).toBe(month)
    const row = button(/^Kavir Towers: 120 sites\. Up to 1 month 66, 1 to 2 months 26, Over 2 months 25/)
    fireEvent.click(tab('Gap'))
    expect(tab('Gap')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText(/Grew by/)).toHaveTextContent('Grew by 93 this year')
    expect(button(/^Kavir Towers/)).toBe(row)
    fireEvent.keyDown(tab('Gap'), { key: 'ArrowLeft' })
    expect(tab('Progress each month')).toHaveFocus()
    // The arrow changed the tab, not the month.
    expect(strip()).toHaveAccessibleName('Status of Azar 1405')
  })

  it('opens the sites of a reason, and of a contractor', async () => {
    await renderPage()
    fireEvent.click(button(/^Temp Power/))
    await screen.findByRole('dialog', { name: 'Temp Power' })
    expect(lastParams(DRILL).f).toEqual(['state:pr', 'category:Temp Power'])
    fireEvent.keyDown(screen.getByRole('dialog').querySelector('button'), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    fireEvent.click(tab(/^Ongoing/))
    fireEvent.click(button(/^Zagros Netco/))
    await screen.findByRole('dialog', { name: 'Zagros Netco' })
    expect(lastParams(DRILL)).toEqual({ root: 'pending', f: ['state:og', 'contractor:2'] })
  })

  it('opens Problematic from Others, and says when there is nothing', async () => {
    const categories = Array.from({ length: 9 }, (_, i) => ({ name: `Reason ${i}`, sites: 20 - i, villages: 40 }))
    change = (data) => ({ ...data, pending: { ...data.pending, categories } })
    await renderPage()
    fireEvent.click(button(/^Others/))
    await screen.findByRole('dialog', { name: 'Problematic' })
    expect(lastParams(DRILL).f).toEqual(['state:pr'])
    fireEvent.keyDown(screen.getByRole('dialog').querySelector('button'), { key: 'Escape' })
    change = (data) => ({ ...data, pending: { ...data.pending, categories: [] } })
    choose('Province', 'Kerman')
    expect(await screen.findByText('No problematic sites')).toBeInTheDocument()
  })

  it('says what is of now beside a past year, and writes no sum', async () => {
    await renderPage()
    expect(screen.queryByText('Pending as of today')).toBeNull()
    expect(document.querySelectorAll('[data-sign]')).toHaveLength(3)
    choose('Year', '1404')
    expect(await screen.findByText('Pending as of today')).toBeInTheDocument()
    expect(document.querySelectorAll('[data-sign]')).toHaveLength(0)
    expect(screen.getByTestId('total-og')).toHaveAccessibleName('Ongoing now: 389 sites, 895 villages. Show details')
    expect(screen.getByText('Now', { selector: '.ik-tag' })).toBeInTheDocument()
  })

  it('opens a year from all years', async () => {
    await renderPage('/reports/drive-test?year=all')
    expect(await heading('Year by year')).toBeInTheDocument()
    expect(strip()).toHaveTextContent('All years')
    fireEvent.click(button(/^1404\./))
    expect(await heading('Month by month')).toBeInTheDocument()
    expect(lastParams(PAGE)).toEqual({ year: '1404' })
  })

  it('shows the basket for one contractor, and the reset brings everything back', async () => {
    await renderPage()
    expect(screen.queryByRole('button', { name: 'Reset the filters' })).toBeNull()
    choose('Contractor', 'Kavir Towers')
    expect(await screen.findByText('Basket on day 1')).toBeInTheDocument()
    expect(strip()).toHaveTextContent(/New \+ 18.*Moved − 1/)
    expect(within(strip()).queryByRole('button', { name: /^New/ })).toBeNull()
    expect(tab('Gap')).toBeInTheDocument()
    fireEvent.click(button('Reset the filters'))
    await waitFor(() => expect(screen.queryByText('Basket on day 1')).toBeNull())
    expect(lastParams(PAGE)).toEqual({})
  })

  it('shows a contractor account its own name and no gap view', async () => {
    authUser.current = { ...PM, role: { name: 'Contractor' } }
    await renderPage()
    expect(screen.getByRole('status', { name: 'Contractor' })).toHaveTextContent('Kavir Towers')
    fireEvent.click(button(/^Filters/))
    expect(screen.queryByRole('button', { name: /^Contractor:/ })).toBeNull()
    expect(screen.queryByRole('tab', { name: 'Gap' })).toBeNull()
  })

  it('counts a contractor from the assignment', async () => {
    authUser.current = { ...PM, role: { name: 'Contractor' } }
    change = (data) => ({ ...data, counted_from: 'assignment' })
    await renderPage()
    expect(screen.getByTestId('total-onair')).toHaveAccessibleName(/^Assignment:/)
    expect(screen.getByTestId('dt-dashboard').textContent).not.toMatch(/on air/i)
  })

  it('exports the page only for who may export', async () => {
    await renderPage()
    choose('Province', 'Kerman')
    fireEvent.click(button('Export'))
    await waitFor(() => expect(saveBlob).toHaveBeenCalled())
    expect(lastParams('/drive-test/export')).toEqual({ province_id: 1 })
  })

  it('hides both exports without the permission', async () => {
    authUser.current = { ...PM, access: { features: { exports: 'none' } } }
    await renderPage()
    fireEvent.click(screen.getByTestId('total-onair'))
    await screen.findByRole('dialog', { name: 'On air' })
    expect(screen.queryByRole('button', { name: 'Export' })).toBeNull()
  })

  it('shows a total of 0, and offers to try again when nothing loads', async () => {
    const none = { sites: 0, villages: 0 }
    change = (data) => ({ ...data, totals: Object.fromEntries(Object.keys(dtxDashboard.totals).map((k) => [k, none])) })
    broken = true
    render(<MemoryRouter><DtDashboard /></MemoryRouter>)
    expect(await screen.findByText('The dashboard did not load')).toBeInTheDocument()
    broken = false
    fireEvent.click(button('Try again'))
    expect(await screen.findByTestId('total-pr')).toHaveAccessibleName('Problematic: 0 sites, 0 villages. Show details')
  })
})

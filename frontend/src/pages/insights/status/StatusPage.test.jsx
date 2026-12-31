// Status (UEP-48, UEP-76): what each control asks the server for, and what
// each role may do. The layout is checked in e2e/insightsStatus.spec.js.
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { coordinatorLenses, holders, national, panel, panelVillages, staffLenses, status } from '../../../../e2e/statusFixtures.js'
import { userWithAccess } from '../../../test/seededAccess'

vi.mock('../../../api/client', () => ({ default: { get: vi.fn() } }))
vi.mock('../../../context/ToastContext', () => ({ useToast: () => ({ error: vi.fn() }) }))
vi.mock('../../../components/NotificationCenter', () => ({ default: () => null }))
vi.mock('../../../lib/download', () => ({ saveBlob: vi.fn(), filenameFrom: () => 'f.xlsx', describeBlobError: vi.fn() }))
const auth = vi.hoisted(() => ({ user: null }))
vi.mock('../../../context/AuthContext', () => ({ useAuth: () => ({ user: auth.user, logout: vi.fn() }) }))

const api = (await import('../../../api/client')).default
const StatusPage = (await import('./StatusPage.jsx')).default

const ANSWERS = {
  '/kpi/status': status, '/kpi/status/holders': holders, '/kpi/status/national': national,
  '/kpi/status/panel': panel, '/kpi/status/panel/villages': panelVillages,
}
function serve({ lenses = staffLenses, view = 'staff', ...changed } = {}) {
  api.get.mockReset()
  api.get.mockImplementation((path, { params = {} } = {}) => {
    if (path === '/kpi/lenses') return Promise.resolve({ data: lenses })
    if (path.endsWith('.xlsx')) return Promise.resolve({ data: new Blob(), headers: {} })
    const query = new URLSearchParams()
    for (const [key, value] of Object.entries(params)) for (const one of [value].flat()) query.append(key, one)
    const answer = changed[path] ?? ANSWERS[path]
    return answer ? Promise.resolve({ data: answer(`http://x/?${query}`, view) }) : Promise.reject(new Error(path))
  })
}
const asked = (path) => api.get.mock.calls.filter(([p]) => p === path).map(([, config]) => config.params)
const signedInAs = (name) => { auth.user = userWithAccess({ full_name: 'Test User', role: { name } }) }

function Where() {
  return <output data-testid="where">{decodeURIComponent(useLocation().search.replaceAll('+', ' '))}</output>
}
async function open(search = '') {
  render(<MemoryRouter initialEntries={[`/reports/status${search}`]}><StatusPage /><Where /></MemoryRouter>)
  await screen.findByTestId('total-assigned')
}
const where = () => screen.getByTestId('where').textContent
const card = (name) => screen.getByRole('region', { name })

beforeEach(() => {
  signedInAs('PM')
  serve()
})

describe('the scope', () => {
  it('opens the members once a kind is chosen, and stays on the country until one is', async () => {
    await open()
    await userEvent.click(await screen.findByRole('button', { name: 'Look at: Whole country' }))
    await userEvent.click(screen.getByRole('option', { name: 'Regional manager' }))
    expect(screen.getByRole('listbox', { name: 'Regional manager' })).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Regional manager: Choose a regional manager' })).toBeInTheDocument()
    expect(where()).toBe('')
    await userEvent.click(screen.getByRole('option', { name: 'Nobakht' }))
    expect(where()).toBe('?scope=rm:Nobakht')
    await waitFor(() => expect(asked('/kpi/status').at(-1)).toEqual({ scope: 'rm:Nobakht' }))
    await userEvent.click(screen.getByRole('button', { name: 'Back to the whole country' }))
    expect(where()).toBe('')
    expect(screen.getByRole('button', { name: 'Look at: Whole country' })).toBeInTheDocument()
  })

  it('still offers people who own nothing any more, and names a province in English', async () => {
    await open('?scope=province:فارس')
    expect(await screen.findByRole('button', { name: 'Province: Fars' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Look at: Province' }))
    await userEvent.click(screen.getByRole('option', { name: 'Coordinator' }))
    expect(screen.getByRole('option', { name: 'Former Coordinator' })).toBeInTheDocument()
  })

  it('of a coordinator is the own area, or one contractor in it', async () => {
    signedInAs('Coordinator')
    serve({ lenses: coordinatorLenses })
    await open()
    expect(screen.queryByRole('button', { name: /^Look at/ })).toBeNull()
    await userEvent.click(await screen.findByRole('button', { name: 'Contractor working there: My area' }))
    await userEvent.click(screen.getByRole('option', { name: 'Pishro Fan' }))
    expect(where()).toBe('?scope=contractor:Pishro Fan')
  })
})

describe('Why not done', () => {
  it('filters the waiting time of its own card, by one reason at a time', async () => {
    await open()
    const dt = card('Drive test not done')
    await userEvent.click(within(dt).getByRole('button', { name: /^Not started/ }))
    expect(within(dt).getByRole('button', { name: 'Not started, show every reason again' })).toBeInTheDocument()
    expect(within(card('ICT not approved')).queryByRole('button', { name: /show every reason again/ })).toBeNull()
    expect(dt).toHaveTextContent('< 1 mo')
    await userEvent.click(within(dt).getByRole('button', { name: /show every reason again/ }))
    expect(within(dt).getByRole('button', { name: /^See who holds/ })).toHaveFocus()
    expect(dt).not.toHaveTextContent('< 1 mo')
  })

  it('shows the waiting time of every card on one press', async () => {
    await open()
    const [first] = screen.getAllByRole('button', { name: 'Waiting time' })
    expect(first).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(first)
    for (const fold of screen.getAllByRole('button', { name: 'Waiting time' })) expect(fold).toHaveAttribute('aria-expanded', 'true')
    expect(card('ICT not approved')).toHaveTextContent('< 1 mo')
  })

  it('opens the panel for the card, or for the chosen reason with every reason of Others', async () => {
    await open()
    const dt = card('Drive test not done')
    await userEvent.click(within(dt).getByRole('button', { name: 'See who holds the 2,074 sites' }))
    expect(await screen.findByRole('dialog', { name: 'Drive test not done' })).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    await userEvent.click(within(dt).getByRole('button', { name: /^Others/ }))
    await userEvent.click(within(dt).getByRole('button', { name: /^See who holds/ }))
    await screen.findByRole('dialog', { name: 'Drive test: Others' })
    expect(asked('/kpi/status/panel').map((p) => p.f)).toEqual([
      ['col:dt'], ['col:dt', 'reason:Ongoing (from CPM)', 'reason:Waiting for re-check', 'reason:Handed back', 'reason:Permit', 'reason:Waiting for review', 'reason:Access road'],
    ])
  })

  it('says so when nothing is waiting', async () => {
    serve({ '/kpi/status': (url, view) => {
      const data = status(url, view)
      return { ...data, columns: { ...data.columns, cra: { ...data.columns.cra, pending: { villages: 0, sites: 0 }, rows: [] } } }
    } })
    await open()
    const cra = card('CRA not approved')
    expect(within(cra).getByText('Nothing is waiting here')).toBeInTheDocument()
    expect(within(cra).queryByRole('button')).toBeNull()
  })
})

describe('the panel', () => {
  it('opens a part, steps back, lists the villages and exports exactly the selection', async () => {
    await open('?scope=rm:Nobakht')
    await userEvent.click(screen.getByTestId('total-dt_done'))
    const root = await screen.findByRole('dialog', { name: 'Drive-tested' })
    await userEvent.click(await within(root).findByRole('button', { name: /^Kavir Towers/ }))
    const part = await screen.findByRole('dialog', { name: 'Kavir Towers' })
    const params = { scope: 'rm:Nobakht', f: ['col:dt_done', 'contractor:Kavir Towers'] }
    await userEvent.click(within(part).getByRole('button', { name: 'Export' }))
    expect(asked('/kpi/status/panel/villages.xlsx')).toEqual([params])
    await userEvent.click(within(part).getByRole('button', { name: 'Open village list' }))
    expect(await within(part).findByRole('list', { name: 'Villages' })).toBeInTheDocument()
    expect(asked('/kpi/status/panel/villages')).toEqual([{ ...params, limit: 100, offset: 0 }])
    await userEvent.click(within(part).getByRole('button', { name: 'Drive-tested' }))
    expect(await screen.findByRole('dialog', { name: 'Drive-tested' })).toBeInTheDocument()
  })
})

describe('Who holds it', () => {
  const names = () => screen.getAllByRole('row').slice(1, -1).map((r) => within(r).getByRole('rowheader').querySelector('b, span').textContent)

  it('sorts by drive test, and by any title', async () => {
    await open('?tab=holders')
    await screen.findByRole('rowheader', { name: 'Total' })
    const [first] = holders('http://x/?group_by=province', 'staff').rows.sort((a, b) => b.dt - a.dt || a.label.localeCompare(b.label))
    expect(names()[0]).toBe(first.label)
    expect(screen.getByRole('columnheader', { name: /^Drive test/ })).toHaveAttribute('aria-sort', 'descending')
    await userEvent.click(screen.getByRole('button', { name: 'Province' }))
    expect(names()[0]).toBe('Alborz')
    await userEvent.click(screen.getByRole('button', { name: 'Province' }))
    expect(names()[0]).toBe('Zanjan')
  })

  it("opens a province into its contractors, and a contractor's bar opens the panel", async () => {
    await open('?tab=holders')
    await userEvent.click(await screen.findByRole('button', { name: /^Tehran\s?Amir/ }))
    const cell = await screen.findByRole('button', { name: /^Tehran, Arvand Tel, ICT not approved/ })
    expect(asked('/kpi/status/holders').at(-1)).toEqual({ group_by: 'province', expand: 'تهران' })
    await userEvent.click(cell)
    expect(await screen.findByRole('dialog', { name: 'Tehran, Arvand Tel: ICT not approved' })).toBeInTheDocument()
    expect(asked('/kpi/status/panel').at(-1).f).toEqual(['col:ict', 'province:تهران', 'contractor:Arvand Tel'])
  })

  it('groups by contractor inside a province, and keeps ?by=', async () => {
    await open('?tab=holders&scope=province:تهران')
    expect(await screen.findByRole('button', { name: 'Group by: By contractor' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^Group by/ }))
    expect(screen.queryByRole('option', { name: 'By province' })).toBeNull()
    await userEvent.click(screen.getByRole('option', { name: 'By CRA region' }))
    expect(where()).toContain('by=region')
  })
})

describe('Against national', () => {
  it('reads an old link, and a row sets the scope and opens Why not done', async () => {
    await open('?tab=national&measure=ict&breakdown=rm')
    expect(screen.getByRole('button', { name: 'Measure: ICT approved' })).toBeInTheDocument()
    expect(asked('/kpi/status/national')).toEqual([{ group_by: 'rm' }])
    await userEvent.click(await screen.findByRole('button', { name: /^Nobakht: / }))
    expect(where()).toContain('tab=why')
    expect(where()).toContain('scope=rm:Nobakht')
    expect(card('Drive test not done')).toBeInTheDocument()
  })

  it('lets a regional manager open a contractor, but no province', async () => {
    signedInAs('RegionalManager')
    serve({ lenses: coordinatorLenses })
    await open('?tab=national')
    expect(await screen.findByRole('img', { name: /^Tehran: / })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Show why/ })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: /^Group by/ }))
    await userEvent.click(screen.getByRole('option', { name: 'By contractor' }))
    expect(await screen.findByRole('button', { name: /^Zagros Netco: .*Show why/ })).toBeInTheDocument()
  })
})

describe('the export and the states', () => {
  it('exports every village in scope, on any view', async () => {
    await open('?tab=national&scope=rm:Nobakht')
    await userEvent.click(screen.getByRole('button', { name: 'Export' }))
    expect(asked('/kpi/status.xlsx')).toEqual([{ scope: 'rm:Nobakht' }])
  })

  it('has no export for a role without that right', async () => {
    auth.user = { ...auth.user, access: { ...auth.user.access, features: [] } }
    await open()
    expect(screen.queryByRole('button', { name: 'Export' })).toBeNull()
  })

  it('says when it did not load, and tries again', async () => {
    api.get.mockImplementation(() => Promise.reject(new Error('down')))
    render(<MemoryRouter initialEntries={['/reports/status']}><StatusPage /></MemoryRouter>)
    expect(await screen.findByText('Status did not load')).toBeInTheDocument()
    serve()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByTestId('total-assigned')).toBeInTheDocument()
  })
})

describe('a contractor', () => {
  beforeEach(() => {
    signedInAs('Contractor')
    serve({ view: 'contractor' })
  })

  it('reads its own name and five totals, and never asks for the pickers', async () => {
    await open()
    expect(screen.getByRole('status', { name: 'Contractor' })).toHaveTextContent('Kavir Towers')
    expect(screen.getByText('Assigned to you')).toBeInTheDocument()
    expect(screen.queryByText('On air')).toBeNull()
    expect(within(card('Drive test not done')).getByRole('button', { name: /^Handed in/ })).toBeInTheDocument()
    expect(asked('/kpi/lenses')).toEqual([])
  })

  it('sees its provinces beside nobody', async () => {
    await open('?tab=national')
    const provinces = await screen.findByRole('region', { name: 'Your provinces' })
    expect(await within(provinces).findByRole('img', { name: /^Kerman: \d+%/ })).toBeInTheDocument()
    expect(within(provinces).queryByRole('button', { name: /Group by|Show why/ })).toBeNull()
    expect(provinces).not.toHaveTextContent(/national/i)
  })

  it('cannot open its provinces into contractors', async () => {
    await open('?tab=holders')
    expect(await screen.findByRole('rowheader', { name: 'Kerman' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { expanded: false, name: /^Kerman/ })).toBeNull()
  })
})

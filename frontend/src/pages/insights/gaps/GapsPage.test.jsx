// Status, Missing approvals (Lifecycle gaps, UEP-80), from its old address: six gaps in three cards, who holds one of them in
// the side panel, and the villages of one holder.
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { gapVillages, gapsOverview, gapsOverviewImported } from '../../../../e2e/fixtures'
import { status } from '../../../../e2e/statusFixtures.js'
import { ToastProvider } from '../../../context/ToastContext'
import { seededAccess } from '../../../test/seededAccess'

vi.mock('../../../api/client', () => ({ default: { get: vi.fn() } }))
const authUser = vi.hoisted(() => ({ current: null }))
vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => globalThis.withSeededAccess({ user: authUser.current, logout: vi.fn() }),
}))

const api = (await import('../../../api/client')).default
const GapsPage = (await import('./GapsPage')).default
const StatusPage = (await import('../status/StatusPage')).default

const OVERVIEW = '/gaps/overview'
const urlOf = (path, params) => `http://uep${path}?${new URLSearchParams(params)}`
/** The server's answers; `change` edits the overview before it is sent. */
const serve = ({ overview = gapsOverviewImported, change = (data) => data } = {}) =>
  api.get.mockImplementation((path, { params } = {}) => {
    const url = urlOf(path, params)
    if (path === OVERVIEW) return Promise.resolve({ data: change(structuredClone(overview(url))) })
    if (path === '/kpi/status') return Promise.resolve({ data: status(url, 'staff') })
    if (path === '/kpi/lenses') return Promise.resolve({ data: { selectable: false, options: {} } })
    if (path === '/gaps/villages') return Promise.resolve({ data: gapVillages(url) })
    return Promise.resolve({ data: new Blob(['x']), headers: {} })
  })
const calls = (path) => api.get.mock.calls.filter(([p]) => p === path).map(([, config]) => config.params)

const account = (role) => ({ role: { name: role }, full_name: 'Pat Person' })
const without = (role, feature) => {
  const access = seededAccess(role)
  const { [feature]: _, ...features } = access.features
  return { ...account(role), access: { ...access, features } }
}

function show({ user = account('PM'), query = '' } = {}) {
  authUser.current = user
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={[`/reports/gaps${query}`]}>
        <Routes>
          <Route path="/reports/gaps" element={<GapsPage />} />
          <Route path="/reports/status" element={<StatusPage />} />
          <Route path="/reports/map" element={<p>The map</p>} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  )
}
const card = (name) => screen.findByRole('region', { name })
const tile = (name) => screen.findByRole('button', { name })
const openPanel = async (user, name = /^ICT pending/) => {
  await user.click(await tile(name))
  return screen.findByRole('dialog')
}
const holders = () => within(screen.getByRole('list', { name: 'Who holds them' })).getAllByRole('button')

beforeEach(() => {
  api.get.mockReset()
  serve()
})

describe('the old address', () => {
  it('is a page of its own for someone without Status', async () => {
    show({ user: without('PM', 'insights_status') })
    expect(await screen.findByRole('heading', { level: 1, name: 'Lifecycle gaps' })).toBeInTheDocument()
    await tile(/^ICT pending/)
  })
})

describe('the cards', () => {
  it('say what is waiting and out of what', async () => {
    show()
    const waiting = await card('Waiting for approval')
    const [ict, cra] = within(waiting).getAllByRole('button')
    expect(ict).toHaveTextContent('ICT pending1,391 31% of 4,433 drive-tested')
    expect(cra).toHaveTextContent('CRA pending575 13% of 4,433 drive-tested')
    const one = await card('One approved, one waiting')
    expect(one).toHaveTextContent('CRA approved, ICT waiting')
    expect(one).toHaveTextContent('ICT approved, CRA waiting')
  })

  it('draw one bar, split into its parts', async () => {
    show()
    const parts = [...(await tile(/^ICT pending/)).querySelectorAll('[data-part]')]
    expect(parts[0].dataset.part).toBe('0')
    expect(parts.reduce((sum, el) => sum + Number(el.style.flexGrow), 0)).toBe(4433)
  })

  it('compare Mojri with every approved village, with the day of the import', async () => {
    show()
    const mojri = await card('Missing in Mojri')
    expect(mojri).toHaveTextContent('Import 12 Azar 1405')
    expect(within(mojri).getAllByRole('button')[0]).toHaveTextContent('426 14% of all 3,069 ICT-approved')
    expect(mojri).toHaveTextContent('108 unclear in file')
  })

  it('are two for a role without the Mojri section', async () => {
    show({ user: account('RegionalManager') })
    await card('Waiting for approval')
    expect(screen.getAllByRole('region', { name: /./ }).map((el) => el.querySelector('h2')?.textContent)).not.toContain('Missing in Mojri')
    expect(document.querySelectorAll('[data-gap]')).toHaveLength(4)
  })

  it('make no button of a gap of 0', async () => {
    serve({ change: (data) => { data.gaps.pending_cra.count = 0; return data } })
    show()
    await tile(/^ICT pending/)
    const zero = document.querySelector('[data-gap="pending_cra"]')
    expect(zero.tagName).toBe('DIV')
    expect(zero).toHaveTextContent('0% of 4,433')
  })
})

describe('before the first Mojri import', () => {
  beforeEach(() => serve({ overview: gapsOverview }))

  it('there is no gap to read, only the way to the import', async () => {
    show()
    const mojri = await card('Missing in Mojri')
    expect(mojri).toHaveTextContent('No Mojri import yet')
    expect(within(mojri).getByRole('link', { name: 'Import tracker' })).toHaveAttribute('href', '/admin/data')
    expect(within(mojri).queryByRole('button')).toBeNull()
  })

  it('a reader who may not import sees no button', async () => {
    show({ user: account('Viewer') })
    expect(await card('Missing in Mojri')).toHaveTextContent('No Mojri import yet')
    expect(screen.queryByRole('link', { name: 'Import tracker' })).toBeNull()
  })
})

describe('the side panel', () => {
  it('lists who holds the gap, largest first, and adds up', async () => {
    const user = userEvent.setup()
    show()
    const panel = await openPanel(user)
    expect(panel).toHaveAccessibleName('Pending ICT approval')
    expect(panel).toHaveTextContent('1,391 villages')
    expect(holders()).toHaveLength(31)
    expect(within(panel).getByText('Total').parentElement).toHaveTextContent('Total1,391')
    expect(within(panel).queryByRole('alert')).toBeNull()
  })

  it('warns when the rows do not make the number', async () => {
    const user = userEvent.setup()
    serve({ change: (data) => { data.rows.pending_ict[0].count += 9; return data } })
    show()
    const panel = await openPanel(user)
    expect(within(panel).getByRole('alert')).toHaveTextContent('The rows add up to 1,400, not 1,391.')
  })

  it('names villages without a province last, and says why', async () => {
    const user = userEvent.setup()
    serve({
      change: (data) => {
        data.rows.pending_ict.unshift({ name: 'Unknown province', count: 7, base: 7, attribution: 'unknown_province' })
        return data
      },
    })
    show()
    await openPanel(user)
    expect(holders().at(-1)).toHaveTextContent('Unknown provinceThe CPM province cell matched none of the 31.7')
  })

  it('groups by another owner and keeps the cards where they are', async () => {
    const user = userEvent.setup()
    show()
    const panel = await openPanel(user)
    await user.click(within(panel).getByRole('button', { name: 'CRA region' }))
    await waitFor(() => expect(holders()).toHaveLength(9))
    expect(calls(OVERVIEW)).toEqual([{ lens: 'province' }, { lens: 'region' }])
    expect(document.querySelectorAll('[data-gap]')).toHaveLength(6)
  })

  it('offers to try again when a grouping does not load', async () => {
    const user = userEvent.setup()
    show()
    const panel = await openPanel(user)
    api.get.mockRejectedValueOnce(new Error('down'))
    await user.click(within(panel).getByRole('button', { name: 'CRA region' }))
    await user.click(await within(panel).findByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(holders()).toHaveLength(9))
  })

  it('opens one holder, and comes back to the same row', async () => {
    const user = userEvent.setup()
    show()
    const panel = await openPanel(user)
    const name = holders()[2].dataset.holder
    await user.click(holders()[2])
    expect(panel).toHaveAccessibleName(name)
    const lines = await within(panel).findAllByRole('link')
    expect(lines[0]).toHaveTextContent('Site S1001 · Kavir Towers')
    expect(lines[0]).toHaveTextContent('CRA approved')
    expect(calls('/gaps/villages')).toEqual([{ gap: 'pending_ict', lens: 'province', key: name, limit: 100, offset: 0 }])
    await user.click(within(panel).getByRole('button', { name: 'Back' }))
    expect(panel).toHaveAccessibleName('Pending ICT approval')
    await waitFor(() => expect(holders()[2]).toHaveFocus())
  })

  it('gives the focus back to the gap when it closes', async () => {
    const user = userEvent.setup()
    show()
    await openPanel(user)
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(await tile(/^ICT pending/)).toHaveFocus()
  })
})

describe('the exports', () => {
  beforeEach(() => { URL.createObjectURL = vi.fn(() => 'blob:x'); URL.revokeObjectURL = vi.fn() })

  it('take the page, the gap, or one holder', async () => {
    const user = userEvent.setup()
    show()
    await tile(/^ICT pending/)
    await user.click(screen.getByRole('button', { name: /^Export/ }))
    await waitFor(() => expect(calls('/gaps/export.xlsx')).toHaveLength(1))
    const panel = await openPanel(user)
    await user.click(within(panel).getByRole('button', { name: 'Export villages' }))
    await waitFor(() => expect(calls('/gaps/villages.xlsx')).toEqual([{ gap: 'pending_ict' }]))
    const name = holders()[0].dataset.holder
    await user.click(holders()[0])
    await user.click(await within(panel).findByRole('button', { name: 'Export villages' }))
    await waitFor(() => expect(calls('/gaps/villages.xlsx')[1]).toEqual({ gap: 'pending_ict', lens: 'province', key: name }))
  })

  it('are not there without the permission', async () => {
    const user = userEvent.setup()
    show({ user: without('PM', 'exports') })
    await openPanel(user)
    expect(screen.queryByRole('button', { name: /^Export/, hidden: true })).toBeNull()
  })
})

describe('the address', () => {
  it('chooses the grouping, and a wrong one is the province', async () => {
    show({ query: '?lens=rm' })
    await tile(/^ICT pending/)
    expect(calls(OVERVIEW)).toEqual([{ lens: 'rm' }])
  })

  it('of the old map tab opens the map', () => {
    show({ query: '?tab=map' })
    expect(screen.getByText('The map')).toBeVisible()
    expect(api.get).not.toHaveBeenCalled()
  })
})

it('says when it could not load, and tries again', async () => {
  const user = userEvent.setup()
  api.get.mockRejectedValue(new Error('down'))
  show()
  const again = await screen.findByRole('button', { name: 'Try again' })
  serve()
  await user.click(again)
  expect(await tile(/^ICT pending/)).toBeVisible()
})

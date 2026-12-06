// Status (UEP-43a): the tab reads what the server counted, every number opens
// the villages behind it, the Excel file asks for exactly the same query, and
// the URL carries the scope and the mode.
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../context/ToastContext'
import { contractorStatus, drillPayload, staffStatus } from './statusFixture'

vi.mock('../../../api/client', () => ({ default: { get: vi.fn() } }))
vi.mock('../CoverageMap.jsx', () => ({ default: () => <div>coverage map</div> }))
const saveBlob = vi.hoisted(() => vi.fn())
vi.mock('../../../lib/download', async (original) => ({ ...(await original()), saveBlob }))

const authUser = vi.hoisted(() => ({ current: { role: { name: 'PM' }, full_name: 'Pat PM' } }))
vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => globalThis.withSeededAccess({ user: authUser.current }),
}))

const api = (await import('../../../api/client')).default
const RolesPerformance = (await import('./RolesPerformance.jsx')).default

function respond(status) {
  api.get.mockImplementation((path, config) => {
    const params = config?.params ?? {}
    if (path === '/kpi/status') return Promise.resolve({ data: status })
    if (path === '/kpi/status/drill') return Promise.resolve({ data: drillPayload(params) })
    if (path.endsWith('.xlsx')) return Promise.resolve({ data: new Blob(['x']), headers: {} })
    return Promise.resolve({ data: { options: {}, past: {}, labels: {}, selectable: false } })
  })
}

const calls = (path) => api.get.mock.calls.filter(([p]) => p === path)

function Where() {
  const location = useLocation()
  return <output data-testid="where">{location.pathname + location.search}</output>
}

function renderAt(path, role) {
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

beforeEach(() => {
  api.get.mockReset()
  saveBlob.mockReset()
})

describe('Status', () => {
  it('draws the chain and the three columns from the server numbers', async () => {
    respond(staffStatus)
    renderAt('/reports/kpi/status', 'PM')
    const chain = await screen.findByRole('region', { name: 'Progress' })
    expect(within(chain).getAllByRole('button')).toHaveLength(6)
    expect(within(chain).getByRole('button', { name: /^Total assigned: 5233 villages/ })).toBeTruthy()
    expect(screen.getByText('As of Wed, 2 Dec 2026')).toBeTruthy()
    for (const name of ['Drive test · not done', 'ICT · not approved', 'CRA · not approved']) {
      expect(screen.getByRole('region', { name })).toBeTruthy()
    }
    expect(calls('/kpi/status')[0][1].params).toEqual({})
  })

  it('has no legend and no Push tag', async () => {
    respond(staffStatus)
    renderAt('/reports/kpi/status', 'PM')
    await screen.findByRole('region', { name: 'Progress' })
    expect(screen.queryByText('Push')).toBeNull()
    expect(screen.queryByText(/in progress$/)).toBeNull()
    expect(screen.queryByText(/most villages × longest wait/)).toBeNull()
  })

  it('draws a box as header, status pill, totals row and name-only rows', async () => {
    respond(staffStatus)
    renderAt('/reports/kpi/status', 'PM')
    const dt = await screen.findByRole('region', { name: 'Drive test · not done' })
    expect(within(dt).getByRole('heading', { name: 'Drive test' })).toBeTruthy()
    expect(within(dt).getByText('In progress')).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'ICT · not approved' })).getByText('In review')).toBeTruthy()
    expect(within(dt).getByRole('button', { name: 'Not done' })).toBeTruthy()
    expect(within(dt).getByRole('button', { name: 'Export Drive test · Not done – 1,930 villages to Excel' })).toBeTruthy()
    // The row has no owner sub-line, no percentage and no meter.
    expect(within(dt).queryByText('Contractor')).toBeNull()
    expect(dt.querySelector('.st-meter, .st-second, .st-old')).toBeNull()
  })

  it('switches to By owner through the URL, and back', async () => {
    const user = userEvent.setup()
    respond(staffStatus)
    renderAt('/reports/kpi/status', 'PM')
    await screen.findByRole('region', { name: 'Progress' })
    const owner = screen.getByRole('button', { name: 'By owner' })
    expect(screen.getByRole('button', { name: 'By reason' }).getAttribute('aria-pressed')).toBe('true')
    await user.click(owner)
    expect(screen.getByTestId('where').textContent).toBe('/reports/kpi/status?mode=owner')
    expect(owner.getAttribute('aria-pressed')).toBe('true')
    const ict = screen.getByRole('region', { name: 'ICT · not approved' })
    expect(within(ict).getByRole('button', { name: /^Contractor, Waiting for feedback · Contractor fix/ })).toBeTruthy()
    expect(within(ict).getByRole('button', { name: 'Export ICT · Contractor – 333 villages to Excel' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'By reason' }))
    expect(screen.getByTestId('where').textContent).toBe('/reports/kpi/status')
  })

  it('reads the scope and the mode from the URL and asks the server for that scope', async () => {
    respond(staffStatus)
    renderAt('/reports/kpi/status?scope=rm:Pirayesh&mode=owner', 'PM')
    await screen.findByRole('region', { name: 'Progress' })
    expect(calls('/kpi/status')[0][1].params).toEqual({ scope: 'rm:Pirayesh' })
    expect(screen.getByRole('button', { name: 'By owner' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('opens who holds a row in the side panel, grouped by the chosen lens', async () => {
    const user = userEvent.setup()
    respond(staffStatus)
    renderAt('/reports/kpi/status?scope=rm:Pirayesh', 'PM')
    const dt = await screen.findByRole('region', { name: 'Drive test · not done' })
    await user.click(within(dt).getByRole('button', { name: /^Health check/ }))
    const dialog = await screen.findByRole('dialog')
    await within(dialog).findByText('Alpha')
    const base = { column: 'dt', reason: 'Health check', owner: 'Contractor', scope: 'rm:Pirayesh' }
    expect(calls('/kpi/status/drill').at(-1)[1].params).toEqual({ ...base, group_by: 'coordinator', unit: 'villages' })
    expect(within(dialog).getByText('Health check')).toBeTruthy()
    expect(within(dialog).getAllByText('1 site').length).toBeGreaterThan(0)
    expect(within(dialog).getByText(/hold these/).textContent).toBe('2 coordinators hold these 2 villages · most pending first')
    for (const lens of ['Coordinator', 'Contractor', 'Province', 'CRA region', 'Regional manager']) {
      expect(within(dialog).getByRole('button', { name: lens })).toBeTruthy()
    }
    await user.click(within(dialog).getByRole('button', { name: 'Province' }))
    await waitFor(() => expect(calls('/kpi/status/drill').at(-1)[1].params.group_by).toBe('province'))
    // A holder's Pending exports exactly its villages.
    await user.click(within(dialog).getByRole('button', { name: 'Export Drive test · Health check · Alpha – 1 village to Excel' }))
    await waitFor(() => expect(saveBlob).toHaveBeenCalled())
    expect(calls('/kpi/status/drill.xlsx')[0][1].params)
      .toEqual({ ...base, group_by: 'province', group_key: 'Alpha', unit: 'villages' })
  })

  it('exports a box number as villages or as sites, with the screen\'s query', async () => {
    const user = userEvent.setup()
    respond(staffStatus)
    renderAt('/reports/kpi/status?scope=rm:Pirayesh', 'PM')
    const dt = await screen.findByRole('region', { name: 'Drive test · not done' })
    await user.click(within(dt).getByRole('button', { name: 'Export Drive test · Health check – 640 villages to Excel' }))
    await waitFor(() => expect(saveBlob).toHaveBeenCalledTimes(1))
    await user.click(within(dt).getByRole('button', { name: 'Export Drive test · Health check – 310 sites to Excel' }))
    await waitFor(() => expect(saveBlob).toHaveBeenCalledTimes(2))
    const base = { column: 'dt', reason: 'Health check', owner: 'Contractor', scope: 'rm:Pirayesh' }
    expect(calls('/kpi/status/drill.xlsx').map(([, c]) => c.params))
      .toEqual([{ ...base, unit: 'villages' }, { ...base, unit: 'sites' }])
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens a box total, and says so when nothing is in it', async () => {
    const user = userEvent.setup()
    respond(staffStatus)
    renderAt('/reports/kpi/status', 'PM')
    const cra = await screen.findByRole('region', { name: 'CRA · not approved' })
    await user.click(within(cra).getByRole('button', { name: 'Not approved' }))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('Nothing is waiting here.')).toBeTruthy()
    expect(calls('/kpi/status/drill').at(-1)[1].params).toEqual({ column: 'cra', group_by: 'coordinator', unit: 'villages' })
  })

  it('labels the page button Export to Excel', async () => {
    const user = userEvent.setup()
    respond(staffStatus)
    renderAt('/reports/kpi/status', 'PM')
    await user.click(await screen.findByRole('button', { name: 'Export to Excel' }))
    await waitFor(() => expect(calls('/kpi/status.xlsx')).toHaveLength(1))
  })

  it('opens a chain card with its own column and no reason', async () => {
    const user = userEvent.setup()
    respond(staffStatus)
    renderAt('/reports/kpi/status', 'PM')
    const chain = await screen.findByRole('region', { name: 'Progress' })
    await user.click(within(chain).getByRole('button', { name: /^ICT approved: 1890/ }))
    await screen.findByRole('dialog')
    await waitFor(() => expect(calls('/kpi/status/drill')).toHaveLength(1))
    expect(calls('/kpi/status/drill')[0][1].params).toEqual({ column: 'ict_approved', unit: 'villages' })
  })

  it('shows a contractor five cards, "You", and no scope picker', async () => {
    respond(contractorStatus)
    renderAt('/reports/kpi/status', 'Contractor')
    const chain = await screen.findByRole('region', { name: 'Progress' })
    expect(within(chain).getAllByRole('button')).toHaveLength(5)
    expect(within(chain).getByRole('button', { name: /^Assigned to you/ })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Drive test · waiting for you' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Whole country/ })).toBeNull()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'By owner' }))
    const dt = screen.getByRole('region', { name: 'Drive test · waiting for you' })
    expect(within(dt).getByRole('button', { name: /^You,/ })).toBeTruthy()
  })

  it('shows an empty column as nothing waiting, not as zeros', async () => {
    respond(staffStatus)
    renderAt('/reports/kpi/status', 'PM')
    const cra = await screen.findByRole('region', { name: 'CRA · not approved' })
    expect(within(cra).getByText('Nothing is waiting here.')).toBeTruthy()
    expect(within(cra).getByText('Clear')).toBeTruthy()
    // Only the totals label opens anything; a zero is plain, never an export.
    expect(within(cra).getAllByRole('button').map((b) => b.textContent)).toEqual(['Not approved'])
  })
})

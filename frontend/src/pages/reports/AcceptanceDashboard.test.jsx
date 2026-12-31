// The Acceptance dashboard (UEP-46, redesigned in UEP-75): the interactions
// that fail quietly. The numbers are tested in accDashboard/model.test.js.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { accxDashboard, accxDrill, accxProgress, accxVillages } from '../../../e2e/accxFixtures.js'

vi.mock('../../api/client', () => ({ default: { get: vi.fn() } }))
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ error: vi.fn() }) }))
vi.mock('../../components/pageMode', () => ({ useFillPage: () => {} }))
vi.mock('../../components/NotificationCenter', () => ({ default: () => null }))
vi.mock('../../lib/download', () => ({ saveBlob: vi.fn(), filenameFrom: () => 'villages.xlsx', describeBlobError: vi.fn() }))
const authUser = vi.hoisted(() => ({ current: null }))
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: authUser.current, logout: vi.fn() }) }))

const api = (await import('../../api/client')).default
const { saveBlob } = await import('../../lib/download')
const AcceptanceDashboard = (await import('./AcceptanceDashboard.jsx')).default

const ACCESS = { features: { exports: 'view' } }
const PM = { role: { name: 'PM' }, full_name: 'Pat Morgan', access: ACCESS }
const PATHS = { page: '/acceptance/dashboard', drill: '/acceptance/dashboard/drill', villages: '/acceptance/dashboard/villages', export: '/acceptance/dashboard/export' }

let dashboard
let broken
function answer(path, { params } = {}) {
  if (broken) return Promise.reject(new Error('down'))
  if (path === PATHS.page) return Promise.resolve({ data: dashboard })
  if (path === PATHS.drill) return Promise.resolve({ data: accxDrill })
  if (path === PATHS.villages) return Promise.resolve({ data: accxVillages(`/?limit=${params.limit}&offset=${params.offset}`) })
  if (path === PATHS.export) return Promise.resolve({ data: new Blob(), headers: {} })
  if (path === '/acceptance/progress') return Promise.resolve({ data: accxProgress })
  return Promise.resolve({ data: [] })
}
const lastParams = (path) => api.get.mock.calls.filter(([p]) => p === path).at(-1)[1].params

function Where() {
  return <output data-testid="where">{useLocation().search}</output>
}
async function renderPage(url = '/reports/acceptance') {
  render(<MemoryRouter initialEntries={[url]}><AcceptanceDashboard /><Where /></MemoryRouter>)
  await screen.findByTestId('acc-dashboard')
}
async function choose(field, option) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${field}:`) }))
  fireEvent.click(screen.getByRole('option', { name: option }))
}
const button = (name) => screen.getByRole('button', { name })
const heading = (name) => screen.findByRole('heading', { name })

beforeEach(() => {
  dashboard = accxDashboard
  broken = false
  authUser.current = PM
  api.get.mockReset()
  api.get.mockImplementation(answer)
  saveBlob.mockReset()
})

describe('AcceptanceDashboard', () => {
  it('switches the whole page between ICT and CRA, ICT, and CRA', async () => {
    await renderPage()
    expect(screen.getByTestId('total-accepted')).toHaveTextContent('Accepted')
    expect(await heading('Where it is stuck')).toBeInTheDocument()
    fireEvent.click(button('CRA'))
    expect(screen.getByTestId('where')).toHaveTextContent('tab=cra')
    expect(screen.getByTestId('total-accepted')).toHaveTextContent('CRA approved')
    expect(screen.getByTestId('total-notFiled')).toBeInTheDocument()
    expect(await heading('Why rejected')).toBeInTheDocument()
  })

  it('counts sites but keeps the percentages on villages', async () => {
    await renderPage()
    const total = () => screen.getByTestId('total-accepted').getAttribute('aria-label')
    expect(total()).toMatch(/^Accepted: 11,227 villages, 5,103 sites, 93% of the drive-tested villages/)
    fireEvent.click(button('Sites'))
    expect(total()).toMatch(/^Accepted: 5,103 sites, 11,227 villages, 93% of the drive-tested villages/)
    expect(screen.queryByTestId('plan-line')).toBeNull()
  })

  it('has a plan line for the year, and none for one province', async () => {
    await renderPage()
    expect(await screen.findByTestId('plan-line')).toBeInTheDocument()
    dashboard = { ...accxDashboard, plans_available: false }
    await choose('Province', 'Kerman')
    await waitFor(() => expect(screen.queryByTestId('plan-line')).toBeNull())
    expect(lastParams(PATHS.page)).toEqual({ province_id: 1 })
  })

  it('resets the filters', async () => {
    await renderPage('/reports/acceptance?tab=ict')
    await choose('Year', '1403')
    expect(screen.getByTestId('where')).toHaveTextContent('year=1403')
    fireEvent.click(button('Reset the filters'))
    expect(screen.getByTestId('where')).toHaveTextContent(/^\?tab=ict$/)
    expect(screen.queryByRole('button', { name: 'Reset the filters' })).toBeNull()
  })

  it('says what is as of now beside a past year', async () => {
    dashboard = { ...accxDashboard, year: 1403, status_today_only: true }
    await renderPage('/reports/acceptance?year=1403')
    expect(screen.getByTestId('total-waiting')).toHaveTextContent('Waiting now')
    expect(screen.getAllByText('Now', { selector: '.ik-tag' })).toHaveLength(2)
    fireEvent.click(screen.getByTestId('total-waiting'))
    await screen.findByRole('dialog', { name: 'Waiting now' })
    expect(lastParams(PATHS.drill).year).toBeUndefined()
  })

  it('opens a month on a press, steps with the arrow keys and opens the accepted villages of one', async () => {
    await renderPage()
    expect(screen.queryByRole('heading', { name: 'Azar 1405' })).toBeNull()
    fireEvent.click(button(/^Azar 1405/))
    expect(await heading('Azar 1405')).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' })
    expect(await heading('Aban 1405')).toBeInTheDocument()
    fireEvent.click(screen.getByTitle('Show these villages'))
    await screen.findByRole('dialog', { name: 'Accepted, Aban 1405' })
    expect(lastParams(PATHS.drill)).toMatchObject({ root: 'approved', period: '1405-08', f: [] })
  })

  it('filters the waiting time from a line, and Esc clears it', async () => {
    await renderPage()
    const line = button(/^Rejected by ICT/)
    fireEvent.click(line)
    expect(line).toHaveAttribute('aria-pressed', 'true')
    expect(button(/^Rejected by ICT, show everything remaining again/)).toBeInTheDocument()
    fireEvent.click(button('See 120 villages'))
    await screen.findByRole('dialog', { name: 'Rejected by ICT' })
    expect(lastParams(PATHS.drill).f).toEqual(['sub:r_ict'])
    fireEvent.keyDown(screen.getByRole('dialog').querySelector('button'), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(line).toHaveAttribute('aria-pressed', 'true')
    act(() => { fireEvent.keyDown(document.body, { key: 'Escape' }) })
    expect(line).toHaveAttribute('aria-pressed', 'false')
  })

  it('gives what has no date a column of its own', async () => {
    await renderPage()
    expect(screen.getAllByText('No date').length).toBeGreaterThan(0)
  })

  it('drills, steps back, and lists and exports exactly that selection', async () => {
    await renderPage()
    fireEvent.click(screen.getByTestId('total-remaining'))
    const panel = screen.getByRole('dialog')
    fireEvent.click(await within(panel).findByRole('button', { name: /^Province 2/ }))
    fireEvent.click(await within(panel).findByRole('button', { name: /^Up to 2 weeks/ }))
    const f = ['province:2', 'age:le_2w']
    fireEvent.click(within(panel).getByRole('button', { name: 'Open village list' }))
    expect(await within(panel).findByText('V-1001')).toBeInTheDocument()
    expect(lastParams(PATHS.villages)).toMatchObject({ root: 'remaining', f, limit: 100, offset: 0 })
    fireEvent.click(within(panel).getByRole('button', { name: 'Export' }))
    await waitFor(() => expect(saveBlob).toHaveBeenCalled())
    expect(lastParams(PATHS.export)).toEqual({ root: 'remaining', stream: 'village', f })
    fireEvent.click(within(within(panel).getByRole('navigation', { name: 'Path' })).getByRole('button', { name: 'Remaining' }))
    await waitFor(() => expect(lastParams(PATHS.drill).f).toEqual([]))
  })

  it('exports every drive-tested village of the filters from the top bar', async () => {
    await renderPage('/reports/acceptance?tab=ict&year=1403')
    await choose('Contractor', 'Zagros Netco')
    fireEvent.click(button('Export'))
    await waitFor(() => expect(saveBlob).toHaveBeenCalled())
    expect(lastParams(PATHS.export)).toEqual({ root: 'dtdone', stream: 'ict', year: '1403', contractor_id: 2, f: [] })
  })

  it('hides the export from who may not export', async () => {
    authUser.current = { ...PM, access: { features: { ...ACCESS.features, exports: 'none' } } }
    await renderPage()
    expect(screen.queryByRole('button', { name: 'Export' })).toBeNull()
  })

  it('shows a contractor its own name, its basket and no gap view', async () => {
    authUser.current = { ...PM, role: { name: 'Contractor' } }
    dashboard = { ...accxDashboard, contractors: accxDashboard.contractors.slice(0, 1) }
    await renderPage()
    expect(screen.getByRole('status', { name: 'Contractor' })).toHaveTextContent('Kavir Towers')
    expect(screen.queryByRole('button', { name: /^Contractor:/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Gap, cumulative' })).toBeNull()
    expect(screen.getByText('Basket on day 1')).toBeInTheDocument()
  })

  it('says why a year has no approvals', async () => {
    const none = { village: { villages: 0, sites: 0 }, ict: { villages: 0, sites: 0 }, cra: { villages: 0, sites: 0 } }
    dashboard = { ...accxDashboard, periods: accxDashboard.periods.map((p) => ({ ...p, approved: none })) }
    await renderPage()
    expect(screen.getByText(/^No approvals are dated this year yet/)).toBeInTheDocument()
  })

  it('offers to try again when the data does not load', async () => {
    broken = true
    render(<MemoryRouter><AcceptanceDashboard /></MemoryRouter>)
    const again = await screen.findByRole('button', { name: 'Try again' })
    broken = false
    fireEvent.click(again)
    expect(await screen.findByTestId('acc-dashboard')).toBeInTheDocument()
  })
})

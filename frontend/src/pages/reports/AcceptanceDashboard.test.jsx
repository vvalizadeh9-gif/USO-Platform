// The Acceptance dashboard (UEP-46, redesigned in UEP-75): the interactions
// that fail quietly. The numbers are tested in accDashboard/model.test.js.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { accxDashboard, accxDrillFor, accxProgress, accxVillages } from '../../../e2e/accxFixtures.js'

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
  if (path === PATHS.drill) return Promise.resolve({ data: accxDrillFor(`/?stream=${params.stream}`) })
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
function choose(field, option) {
  if (!screen.queryByRole('dialog', { name: 'Filters' })) fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${field}:`) }))
  fireEvent.click(screen.getByRole('button', { name: option }))
}
const fields = () => {
  if (!screen.queryByRole('dialog', { name: 'Filters' })) fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
  const names = [...screen.getByRole('dialog', { name: 'Filters' }).querySelectorAll('[data-key]')].map((el) => el.dataset.key)
  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
  return names
}
const strip = () => document.querySelector('.db-strip')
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
  it('switches the whole page between ICT + CRA, ICT, and CRA', async () => {
    await renderPage()
    expect(screen.getByText('Data of 18 Azar, 08:00')).toBeInTheDocument()
    expect(screen.getByTestId('total-accepted')).toHaveTextContent('Accepted')
    expect(await heading('Approvals missing')).toBeInTheDocument()
    expect(screen.getByText(/some miss both/)).toHaveTextContent('1,618 approvals for 809 villages, some miss both')
    fireEvent.click(button('CRA'))
    expect(screen.getByTestId('where')).toHaveTextContent('tab=cra')
    expect(screen.getByTestId('total-accepted')).toHaveTextContent('CRA approved')
    fireEvent.click(screen.getByRole('tab', { name: 'No answer yet 567' }))
    expect(button(/^Kavir Towers: 176 villages/)).toBeInTheDocument()
  })

  it('counts villages, with no switch to sites and no gap', async () => {
    await renderPage()
    expect(screen.getByTestId('total-accepted')).toHaveAccessibleName('Accepted: 11,227 villages, 93% of drive-tested. Show details')
    expect(screen.queryByRole('button', { name: 'Sites' })).toBeNull()
    expect(screen.queryByText(/^Gap/)).toBeNull()
  })

  it('offers the province for ICT, the CRA region for CRA, and both together', async () => {
    await renderPage()
    expect(fields()).toEqual(['year', 'contractor', 'province', 'region'])
    fireEvent.click(button('ICT'))
    expect(fields()).toEqual(['year', 'contractor', 'province'])
    fireEvent.click(button('CRA'))
    expect(fields()).toEqual(['year', 'contractor', 'region'])
  })

  it('narrows to a province or a CRA region, never both', async () => {
    await renderPage()
    choose('Province', 'Kerman')
    expect(lastParams(PATHS.page)).toEqual({ province_id: 1 })
    choose('CRA region', 'South East')
    expect(lastParams(PATHS.page)).toEqual({ cra_region: 'South East' })
    expect(lastParams('/acceptance/progress')).toEqual({ cra_region: 'South East', year: 1405 })
    choose('Province', 'Kerman')
    expect(lastParams(PATHS.page)).toEqual({ province_id: 1 })
  })

  it('drops a filter that the next view does not offer', async () => {
    await renderPage('/reports/acceptance?tab=cra')
    choose('CRA region', 'South East')
    fireEvent.click(button('ICT'))
    await waitFor(() => expect(lastParams(PATHS.page)).toEqual({}))
    expect(screen.queryByRole('button', { name: 'Reset the filters' })).toBeNull()
  })

  it('has a plan for the year, and none for one province', async () => {
    await renderPage()
    expect(await screen.findByTestId('plan-key')).toBeInTheDocument()
    expect(strip()).toHaveTextContent('Azar 140562 behind118 of 180 planned by todayAt this pace 197 of 300')
    dashboard = { ...accxDashboard, plans_available: false }
    choose('Province', 'Kerman')
    await waitFor(() => expect(screen.queryByTestId('plan-key')).toBeNull())
    expect(strip()).toHaveTextContent('118 accepted. No plan for one province')
  })

  it('resets the filters', async () => {
    await renderPage('/reports/acceptance?tab=ict')
    choose('Year', '1403')
    expect(screen.getByTestId('where')).toHaveTextContent('year=1403')
    fireEvent.click(button('Reset the filters'))
    expect(screen.getByTestId('where')).toHaveTextContent(/^\?tab=ict$/)
    expect(screen.queryByRole('button', { name: 'Reset the filters' })).toBeNull()
  })

  it('says what is as of now beside a past year', async () => {
    dashboard = { ...accxDashboard, year: 1403, status_today_only: true }
    await renderPage('/reports/acceptance?year=1403')
    expect(screen.getByText('Remaining as of today')).toBeInTheDocument()
    expect(screen.getByTestId('total-waiting')).toHaveTextContent('No answer yet567 villagesto follow upnow')
    expect(screen.getAllByText('Now', { selector: '.ik-tag' })).toHaveLength(1)
    fireEvent.click(screen.getByTestId('total-waiting'))
    await screen.findByRole('dialog', { name: 'No answer yet now' })
    expect(lastParams(PATHS.drill).year).toBeUndefined()
  })

  it('steps the months with the arrow keys and opens the villages of one', async () => {
    await renderPage()
    expect(strip()).toHaveTextContent('Azar 1405')
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' })
    expect(strip()).toHaveTextContent('Aban 1405')
    fireEvent.click(within(strip()).getByRole('button', { name: /^Accepted/ }))
    await screen.findByRole('dialog', { name: 'Accepted, Aban 1405' })
    expect(lastParams(PATHS.drill)).toMatchObject({ root: 'approved', period: '1405-08', f: [] })
    fireEvent.keyDown(screen.getByRole('dialog').querySelector('button'), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    fireEvent.click(within(strip()).getByRole('button', { name: /^DT/ }))
    await screen.findByRole('dialog', { name: 'Drive-tested, Aban 1405' })
    expect(lastParams(PATHS.drill)).toMatchObject({ root: 'dtdone', period: '1405-08', f: [] })
  })

  it('opens the CRA lines by CRA region and the ICT lines by province', async () => {
    await renderPage()
    fireEvent.click(button(/^CRA, no answer yet: 567 villages/))
    const panel = await screen.findByRole('dialog', { name: 'CRA, no answer yet' })
    expect(await within(panel).findByText('By CRA region')).toBeInTheDocument()
    expect(within(panel).queryByText('By province')).toBeNull()
    expect(lastParams(PATHS.drill)).toMatchObject({ root: 'waiting', stream: 'cra' })
    fireEvent.keyDown(panel.querySelector('button'), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    fireEvent.click(button(/^ICT, rejected: 242 villages/))
    expect(await within(await screen.findByRole('dialog', { name: 'ICT, rejected' })).findByText('By province')).toBeInTheDocument()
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
    choose('Contractor', 'Zagros Netco')
    fireEvent.click(button('Export'))
    await waitFor(() => expect(saveBlob).toHaveBeenCalled())
    expect(lastParams(PATHS.export)).toEqual({ root: 'dtdone', stream: 'ict', year: '1403', contractor_id: 2, f: [] })
  })

  it('hides the export from who may not export', async () => {
    authUser.current = { ...PM, access: { features: { ...ACCESS.features, exports: 'none' } } }
    await renderPage()
    expect(screen.queryByRole('button', { name: 'Export' })).toBeNull()
  })

  it('shows a contractor its own name and no contractor filter', async () => {
    authUser.current = { ...PM, role: { name: 'Contractor' } }
    dashboard = { ...accxDashboard, contractors: accxDashboard.contractors.slice(0, 1) }
    await renderPage()
    expect(screen.getByRole('status', { name: 'Contractor' })).toHaveTextContent('Kavir Towers')
    expect(fields()).toEqual(['year', 'province', 'region'])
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

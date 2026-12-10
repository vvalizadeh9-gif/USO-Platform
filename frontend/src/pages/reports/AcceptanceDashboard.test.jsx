// The Acceptance dashboard (UEP-46): the interactions that fail quietly.
//   * tabs switch and keep ?tab=; tiles open the panel; › and the breadcrumb;
//   * a row click filters the age chart and Esc clears it;
//   * "Show all" expands a section; the year changes the as-of note;
//   * one province hides the PIP; both themes render.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { accxDashboard, accxDrill, accxProgress } from '../../../e2e/accxFixtures.js'

vi.mock('../../api/client', () => ({ default: { get: vi.fn() } }))
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ error: vi.fn() }) }))
vi.mock('../../components/pageMode', () => ({ useFillPage: () => {} }))
const authUser = vi.hoisted(() => ({ current: { role: { name: 'PM' } } }))
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: authUser.current }) }))

const api = (await import('../../api/client')).default
const AcceptanceDashboard = (await import('./AcceptanceDashboard.jsx')).default
const { setTheme } = await import('../../shell/theme')

let dashboard = accxDashboard
function serve() {
  api.get.mockImplementation((path) => {
    if (path === '/acceptance/dashboard') return Promise.resolve({ data: dashboard })
    if (path === '/acceptance/dashboard/drill') return Promise.resolve({ data: accxDrill })
    if (path === '/acceptance/progress') return Promise.resolve({ data: accxProgress })
    return Promise.resolve({ data: { total: 0, site_count: 0, label: '', rows: [] } })
  })
}

function Where() {
  return <output data-testid="where">{useLocation().search}</output>
}

async function renderPage(url = '/reports/acceptance') {
  render(<MemoryRouter initialEntries={[url]}><AcceptanceDashboard /><Where /></MemoryRouter>)
  await screen.findByText('Month by month')
}

beforeEach(() => {
  dashboard = accxDashboard
  authUser.current = { role: { name: 'PM' } }
  api.get.mockReset()
  serve()
})

describe('AcceptanceDashboard', () => {
  it('switches tabs, keeps ?tab= and relabels the tiles', async () => {
    await renderPage()
    expect(screen.getByTestId('tile-approved')).toHaveTextContent('Fully accepted')
    fireEvent.click(screen.getByRole('tab', { name: 'ICT' }))
    expect(screen.getByTestId('where')).toHaveTextContent('tab=ict')
    expect(screen.getByTestId('tile-approved')).toHaveTextContent('ICT approved')
    expect(screen.getByText('Signal quality')).toBeInTheDocument()
  })

  it('opens the panel from a tile, drills, steps back and shows all', async () => {
    await renderPage()
    fireEvent.click(screen.getByTestId('tile-remaining'))
    const panel = screen.getByRole('dialog')
    await within(panel).findByText('By province')
    fireEvent.click(within(panel).getByRole('button', { name: 'Show all 14' }))
    expect(within(panel).getByText('Province 14')).toBeInTheDocument()
    fireEvent.click(within(panel).getByText('Kavir Towers'))
    const path = within(panel).getByRole('navigation', { name: 'Path' })
    expect(path).toHaveTextContent('Fully accepted · Remaining›Kavir Towers')
    fireEvent.click(within(path).getByRole('button', { name: 'Fully accepted · Remaining' }))
    await waitFor(() => expect(within(path).queryByText('Kavir Towers')).toBeNull())
  })

  it('filters the age chart from a row, and Esc clears it', async () => {
    await renderPage()
    const chart = screen.getByTestId('age-chart')
    const all = chart.dataset.total
    fireEvent.click(screen.getByRole('button', { name: /^Rejected by ICT: .* Filter the age chart/ }))
    await waitFor(() => expect(chart.dataset.total).not.toBe(all))
    act(() => { fireEvent.keyDown(document, { key: 'Escape' }) })
    await waitFor(() => expect(chart.dataset.total).toBe(all))
  })

  it('opens the panel from a row ›', async () => {
    await renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Waiting for both: show details' }))
    expect(within(screen.getByRole('dialog')).getByRole('navigation', { name: 'Path' })).toHaveTextContent('Waiting›Waiting for both')
  })

  it('reads a past year as of its end', async () => {
    dashboard = { ...accxDashboard, year: 1403, as_of_today: false, status_today_only: true }
    await renderPage('/reports/acceptance?year=1403')
    expect(screen.getByText('Totals as of the end of 1403')).toBeInTheDocument()
    expect(screen.getByText('today only')).toBeInTheDocument()
  })

  it('hides the PIP for one province', async () => {
    await renderPage()
    expect(await screen.findByTestId('pip-internal')).toBeInTheDocument()
    dashboard = { ...accxDashboard, plans_available: false }
    // UEP-47: the scope lives in the page header's filter popover.
    fireEvent.click(screen.getByRole('button', { name: /^Filters:/ }))
    const province = within(screen.getByRole('dialog', { name: 'Filters' })).getByRole('group', { name: 'Province' })
    fireEvent.click(within(province).getAllByRole('button')[1])
    expect(await screen.findByText(/not shown for one province/)).toBeInTheDocument()
    expect(screen.queryByTestId('pip-internal')).toBeNull()
  })

  it('renders in both themes, from the app-wide theme (UEP-47)', async () => {
    for (const theme of ['dark', 'light']) {
      act(() => setTheme(theme))
      await renderPage()
      expect(document.body).toHaveClass(theme)
      expect(screen.getByTestId('tile-approved')).toBeInTheDocument()
      expect(screen.queryByRole('switch')).toBeNull()
      cleanup()
    }
  })

  it('keeps the stream tabs and the filter button in the one page header', async () => {
    await renderPage()
    const header = screen.getByTestId('page-header')
    expect(within(header).getByRole('heading', { level: 1, name: 'Acceptance' })).toBeInTheDocument()
    expect(within(header).getByRole('tab', { name: 'ICT' })).toBeInTheDocument()
    expect(within(header).getByRole('button', { name: /^Filters: 1405 · Villages · All provinces · All contractors$/ })).toBeInTheDocument()
    expect(within(header).getByRole('button', { name: 'Export' })).toBeInTheDocument()
  })
})

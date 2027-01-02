// UEP Home's role variants (UEP role access §5): the region landing for a
// Regional Manager, the work landing for the five problem-category owners,
// and the standard Home, unchanged, for everyone else.
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fixHome } from '../../e2e/fixFixtures.js'

vi.mock('../api/client', () => ({ default: { get: vi.fn() } }))

const auth = vi.hoisted(() => ({ current: null }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => globalThis.withSeededAccess(auth.current) }))

const home = vi.hoisted(() => ({ current: null }))
// The bell polls its own feed: tested in NotificationCenter.test.jsx.
vi.mock('../components/NotificationCenter', () => ({ default: () => null }))
vi.mock('../shell/HomeData', () => ({ useHomeData: () => home.current }))

const api = (await import('../api/client')).default
const Home = (await import('./Home')).default

const ZERO = { pending: 0, overdue: 0, due_soon: 0, done_today: 0 }
const homeData = (groups = []) => ({
  groups,
  totals: ZERO,
  trends: { pending: [], overdue: [], due_soon: [], done: [] },
  sla_uniform_days: null,
})

const AREA = {
  scope: { lens: 'rm', key: 'Allahyar', label: 'Allahyar', chip: '3 provinces · 1 CRA regions', selectable: false, past: false, provinces: 3, cra_regions: 1 },
  as_of: '2026-11-01T08:00:00Z',
  read_only: false,
  totals: {
    villages: 1200,
    onair: { count: 1000, rate: 83.3 },
    dt: { count: 800, rate: 66.7 },
    full: { count: 300, rate: 37.5 },
    ict: { count: 500, rate: 62.5 },
    cra: { count: 400, rate: 50 },
  },
  national: { onair: 80, dt: 60, full: 30, ict: 55, cra: 45 },
  breakdown: 'province',
  breakdowns: ['province'],
  rows: [],
  low_sample_threshold: 10,
}

function as(role, data = homeData()) {
  auth.current = { user: { first_name: 'Sara', role: { name: role } } }
  home.current = { data, error: null, counts: {}, reload: vi.fn() }
}

const draw = () => render(<MemoryRouter><Home /></MemoryRouter>)
const appNames = () => within(screen.getByRole('complementary', { name: 'Apps' }))
  .getAllByRole('link').map((link) => link.querySelector('.uh-app-name').textContent)

beforeEach(() => {
  vi.clearAllMocks()
  api.get.mockImplementation((url) => (url === '/kpi/area'
    ? Promise.resolve({ data: AREA })
    : Promise.reject(new Error(`unexpected ${url}`))))
})

describe('the region landing (Regional Manager)', () => {
  it('shows the region today, each count opening Roles performance › My area on its measure', async () => {
    as('RegionalManager')
    draw()
    const card = (await screen.findByRole('heading', { name: 'Your region' })).closest('section')
    const rows = within(card).getAllByRole('link')
    expect(rows.map((r) => r.querySelector('.uh-row-text b').textContent)).toEqual(['On air', 'CRA approved', 'Drive-tested', 'ICT approved'])
    expect(rows.map((r) => r.querySelector(':scope > small').textContent)).toEqual([
      '1,000 of 1,200 villages', '400 of 800 tested villages', '800 of 1,200 villages', '500 of 800 tested villages',
    ])
    expect(rows.map((r) => r.getAttribute('href'))).toEqual([
      '/reports/status?tab=national&measure=onair', '/reports/status?tab=national&measure=cra',
      '/reports/status?tab=national&measure=dt', '/reports/status?tab=national&measure=ict',
    ])
    expect(api.get).toHaveBeenCalledWith('/kpi/area', { params: {} })
  })

  it('says the scope in the greeting, and has no numbers box and no work cards', async () => {
    as('RegionalManager')
    draw()
    expect(await screen.findByTestId('home-scope')).toHaveTextContent('Your provinces: 3')
    expect(screen.queryByRole('region', { name: 'Your numbers' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Your work' })).not.toBeInTheDocument()
  })

  it('offers exactly Explorer and the Insights pages', async () => {
    as('RegionalManager')
    draw()
    await screen.findByRole('heading', { name: 'Your region' })
    expect(appNames()).toEqual(['Explorer', 'Status', 'Map', 'Lifecycle gaps'])
  })

  it('says what went wrong when the region does not load', async () => {
    api.get.mockRejectedValue({ response: { data: { detail: 'This account is not linked to a name in the province mapping.' } } })
    as('RegionalManager')
    draw()
    expect(await screen.findByRole('alert')).toHaveTextContent('not linked to a name')
  })

  it('shows a calm empty state, and never asks for the area, when no provinces are linked', () => {
    as('RegionalManager')
    auth.current.user.kpi_linked = false
    draw()
    expect(screen.getByTestId('region-empty')).toHaveTextContent(
      'No provinces are linked to your account yet. Your administrator can add them.',
    )
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(api.get).not.toHaveBeenCalledWith('/kpi/area', expect.anything())
  })
})

describe('the work landing (problem-category owners)', () => {
  const serve = (data) => api.get.mockResolvedValue({ data })

  it.each(['NwgPlanning', 'ManagedService', 'HuaweiCleanup', 'CpgPower', 'CpgRolloutPM'])(
    'gives %s their numbers, the way to the Fix queue, and no apps', async (role) => {
      as(role)
      serve({ totals: { assigned: 0, resolved: 0, sent_on: 0, basket: 0, late: 0, days_to_fix: null }, sites: [] })
      draw()
      const numbers = within(await screen.findByRole('region', { name: 'Your numbers' }))
      expect(numbers.getByText('In your basket').previousSibling).toHaveTextContent('0')
      expect(numbers.getByText('Days to fix, average').previousSibling).toHaveTextContent('–')
      expect(numbers.getByRole('link', { name: 'Go to the fix queue' })).toHaveAttribute('href', '/my-fix-queue')
      expect(screen.getByTestId('work-empty')).toHaveTextContent('Nothing is waiting on you.')
      expect(screen.queryByRole('complementary', { name: 'Apps' })).not.toBeInTheDocument()
    },
  )

  it('lists the ten oldest sites, each opening in the Fix queue, and the way to all of them', async () => {
    as('CpgPower', homeData([{ key: 'acceptance', label: 'Acceptance', tickets: [{ queue_key: 'case_team_basket', holder: 'self', short_label: 'Recover', count: 3, url: '/acceptance/basket' }] }]))
    serve(fixHome)
    draw()
    const card = within((await screen.findByRole('heading', { name: 'Your sites, oldest first' })).closest('section'))
    expect(card.getAllByRole('listitem')).toHaveLength(10)
    expect(card.getAllByRole('listitem')[0]).toHaveTextContent('30 days, late')
    expect(card.getByRole('link', { name: /SITE-70000/ })).toHaveAttribute('href', '/my-fix-queue?site=9000')
    expect(card.getByText('The line marks the 7 days you have')).toBeInTheDocument()
    expect(card.getByRole('link', { name: 'See all 23 sites' })).toHaveAttribute('href', '/my-fix-queue')
    expect(card.getByRole('link', { name: '3 villages to recover in Acceptance' })).toHaveAttribute('href', '/acceptance/basket')
  })
})

describe('the standard Home', () => {
  it.each(['PM', 'Coordinator', 'Contractor'])('keeps %s on the caught-up card, with Insights', (role) => {
    as(role)
    draw()
    expect(screen.getByText("You're all caught up")).toBeInTheDocument()
    expect(screen.queryByTestId('work-empty')).not.toBeInTheDocument()
    expect(screen.queryByTestId('home-scope')).not.toBeInTheDocument()
    expect(appNames()).toContain('Insights')
    expect(api.get).not.toHaveBeenCalled()
  })
})

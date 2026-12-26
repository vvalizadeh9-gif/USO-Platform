// Rollout today (UEP-55, UEP-101): the rules, the curve from data to markup,
// this month's tiles, and the highest and lowest places.
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../api/client', () => ({ default: { get: vi.fn(), put: vi.fn() } }))
vi.mock('../../components/NotificationCenter', () => ({ default: () => null }))
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => globalThis.withSeededAccess({ user: { full_name: 'Pat Person', role: { name: 'Viewer' } } }),
}))

const api = (await import('../../api/client')).default
const RolloutCurve = (await import('./RolloutCurve')).default
const RolloutToday = (await import('./RolloutToday')).default
const { WORDS, columnsOf } = await import('./chart/curve')
const { endsOf, passText, percent, pill, planWords, rateText, readSteps, sparkHeights } = await import('./rolloutModel')

const step = (key, label, villages, sites, base, pct, this_month = null) =>
  ({ key, label, villages, sites, base, pct, this_month })
const STEPS = [
  step('assigned', 'Assigned', 1000, 400, null, null),
  step('on_air', 'On air', 700, 300, 'assigned', 70, 12),
  step('dt_done', 'Drive-tested', 500, 220, 'on_air', 71.4, 9),
  step('ict_approved', 'ICT approved', 300, 120, 'dt_done', 60, 5),
  step('cra_approved', 'CRA approved', 250, 100, 'dt_done', 50, 4),
  step('both_approved', 'Accepted', 200, 80, 'dt_done', 40, 3),
]
const place = (key, name, dt_done, ict, cra) => ({ key, name, dt_done, ict, cra })
const PROVINCES = {
  all: [
    place('تهران', 'Tehran', 100, 50, 90), place('ایلام', 'Ilam', 40, 4, 10),
    place('قم', 'Qom', 20, 16, 2), place('یزد', 'Yazd', 9, 9, 9),
  ],
  regions: [place('North', 'North', 120, 66, 60), place('South West', 'South West', 40, 4, 10)],
}
const DATA = {
  generated_at: '2026-12-14T05:10:00+00:00',
  month: { label: 'Azar 1405', day: 23, days: 30 },
  strip: [
    { key: 'on_air', label: 'On air', now: 120, ref: 100, delta: 20, series: [5, 6, 7, 8, 9, 120], sites: 41, plan: null },
    { key: 'dt_done', label: 'Drive-tested', now: 80, ref: 80, delta: 0, series: [1, 2, 3, 4, 5, 80], sites: 28, plan: { month: 32, due: 25, unit: 'sites' } },
    { key: 'ict_approved', label: 'ICT approved', now: 40, ref: null, delta: null, series: [null, null, null, 3, 4, 40], sites: 12, plan: { month: 70, due: 50, unit: 'villages' } },
    { key: 'cra_approved', label: 'CRA approved', now: null, ref: 60, delta: -50, series: [null, null, null, 3, 4, null], sites: null, plan: null },
  ],
  funnel: { steps: STEPS, bottleneck: 'cra_approved' },
  provinces: PROVINCES,
  subscribed: false,
}

beforeEach(() => {
  vi.clearAllMocks()
  globalThis.ResizeObserver = class {
    constructor(cb) { this.cb = cb }
    observe() { this.cb([{ contentRect: { width: 1200, height: 420 } }]) }
    disconnect() {}
  }
})

describe('the rules', () => {
  it('says a share and a pass rate in words, never 100% while one is missing', () => {
    expect([percent(0), percent(0.001), percent(0.714), percent(0.999), percent(1)]).toEqual(['0%', '<1%', '71%', '99%', '100%'])
    expect(readSteps(STEPS).map(rateText)).toEqual(['all villages', '70% of all', '71% of on air', '60% of tested', '50% of tested', '40% of tested'])
    expect(passText(STEPS[5])).toBe('40% of drive-tested')
  })

  it('has no change where there is nothing to compare with', () => {
    expect(pill(-50)).toMatchObject({ up: false, text: '50%', label: 'Down 50% on last month' })
    expect(pill(null)).toBeNull()
    expect(sparkHeights([null, 5, 10])).toEqual([0, 50, 100])
  })

  it('compares a tile with what its plan has due by today, in the unit of the plan', () => {
    expect(planWords(DATA.strip[1])).toEqual({ isBehind: false, text: '3 ahead', month: 'plan 32 sites', due: 'Due by today: 25 sites' })
    expect(planWords(DATA.strip[2])).toMatchObject({ isBehind: true, text: '10 behind', month: 'plan 70' })
    expect(planWords({ now: 50, plan: DATA.strip[2].plan })).toMatchObject({ isBehind: false, text: 'on plan' })
    expect(planWords({ now: null, plan: DATA.strip[2].plan })).toMatchObject({ isBehind: false, text: '' })
  })

  it('ranks places by their share of tested villages, without the ones too small to compare', () => {
    expect(endsOf(PROVINCES.all, 'ict')).toMatchObject({ high: { name: 'Qom', done: 16, of: 20 }, low: { name: 'Ilam' } })
    expect(endsOf([PROVINCES.all[0]], 'ict')).toMatchObject({ high: { name: 'Tehran' }, low: null })
    expect(endsOf([PROVINCES.all[3]], 'ict')).toEqual({ high: null, low: null })
  })
})

describe('the curve', () => {
  it('draws heights in proportion to villages, and ICT and CRA side by side on the tested level', () => {
    const at = Object.fromEntries(columnsOf(readSteps(STEPS), 1200, 430).map((column) => [column.step.key, column]))
    expect(at.dt_done.own / at.assigned.own).toBeCloseTo(0.5)
    expect(at.ict_approved.level).toBe(at.dt_done.level)
    expect(at.cra_approved.level).toBe(at.dt_done.level)
    expect(at.ict_approved.own / at.dt_done.own).toBeCloseTo(0.6)
    expect(at.assigned.level + WORDS).toBeLessThan(430)
  })

  it('survives a start with nothing in it', () => {
    const columns = columnsOf(readSteps(STEPS.map((s) => ({ ...s, villages: 0 }))), 1200, 430)
    expect(columns.map((column) => column.own)).toEqual([0, 0, 0, 0, 0, 0])
  })

  it('has one link for each step, to its Insights page, naming villages and sites', () => {
    render(<MemoryRouter><RolloutCurve steps={STEPS} /></MemoryRouter>)
    const links = screen.getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/reports/drive-test', '/reports/drive-test', '/reports/drive-test',
      '/reports/acceptance', '/reports/acceptance', '/reports/acceptance',
    ])
    expect(links[0]).toHaveAccessibleName('Assigned: 1,000 villages, 400 sites. Open in Insights')
    expect(screen.getByText('In parallel')).toBeInTheDocument()
    fireEvent.mouseEnter(links[2])
    fireEvent.mouseLeave(links[2])
  })
})

describe('the page', () => {
  const open = async () => {
    render(<MemoryRouter><RolloutToday /></MemoryRouter>)
    await screen.findByRole('region', { name: 'This month, Azar 1405' })
  }

  beforeEach(() => { api.get.mockResolvedValue({ data: DATA }) })

  it('has no date line, no chart title and no Monday button of its own', async () => {
    await open()
    expect(screen.getByRole('heading', { level: 1, name: 'Rollout today' })).toBeInTheDocument()
    expect(screen.queryByText(/day 23 of 30/)).toBeNull()
    expect(screen.queryByText('From assigned to accepted')).toBeNull()
    expect(screen.queryByRole('button', { name: /Monday/ })).toBeNull()
    expect(api.get).toHaveBeenCalledTimes(1)
  })

  it('shows villages first, sites second, the plan where there is one and six months where not', async () => {
    await open()
    expect(screen.getByText('villages, 41 sites')).toBeInTheDocument()
    expect(screen.getByLabelText(/On air, last six months: 5, 6/)).toBeInTheDocument()
    expect(screen.getByText('3 ahead')).toHaveAttribute('title', 'Due by today: 25 sites')
    expect(screen.getByText('10 behind')).toHaveClass('is-behind')
    expect(screen.getAllByLabelText(/on last month$/)).toHaveLength(3)
    expect(screen.getByLabelText(/CRA approved, last six months: .*not recorded$/)).toBeInTheDocument()
  })

  it('has the highest and lowest province for ICT and region for CRA, each opening the Map', async () => {
    await open()
    const places = (name) => within(screen.getByRole('region', { name })).getAllByRole('link')
    expect(places('ICT by province').map((a) => a.textContent)).toEqual(['QomHighest80%', 'IlamLowest10%'])
    expect(places('CRA by region').map((a) => a.textContent)).toEqual(['NorthHighest50%', 'South WestLowest25%'])
    expect(places('ICT by province')[1]).toHaveAttribute('href', `/reports/map?province=${encodeURIComponent('ایلام')}`)
    expect(places('CRA by region')[1]).toHaveAttribute('href', '/reports/map?tab=cra&region=South%20West')
    expect(places('ICT by province')[0]).toHaveAttribute('title', 'Qom: 16 of 20 drive-tested villages')
  })

  it('says so where no place has enough tested villages', async () => {
    api.get.mockResolvedValue({ data: { ...DATA, provinces: { all: [], regions: [] } } })
    await open()
    expect(screen.getAllByText('Not enough tested villages yet')).toHaveLength(2)
  })
})

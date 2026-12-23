// UEP-55: Rollout today. The model's rules, the funnel from data to markup,
// the page and its Monday toggle.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../api/client', () => ({ default: { get: vi.fn(), put: vi.fn() } }))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('../../context/ToastContext', () => ({ useToast: () => toast }))
vi.mock('../../components/NotificationCenter', () => ({ default: () => null }))
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => globalThis.withSeededAccess({ user: { full_name: 'Pat Person', role: { name: 'Viewer' } } }),
}))

const api = (await import('../../api/client')).default
const Funnel = (await import('./Funnel')).default
const RolloutToday = (await import('./RolloutToday')).default
const { barWidth, layout, passText, pill, sparkHeights, tipLines } = await import('./rolloutModel')

const step = (key, label, villages, sites, base, pct, this_month = null) =>
  ({ key, label, villages, sites, base, pct, this_month })
const STEPS = [
  step('assigned', 'Assigned', 1000, 400, null, null),
  step('on_air', 'On air', 700, 300, 'assigned', 70, 12),
  step('dt_done', 'Drive Test', 500, 220, 'on_air', 71.4, 9),
  step('ict_approved', 'ICT approved', 300, 120, 'dt_done', 60, 5),
  step('cra_approved', 'CRA approved', 250, 100, 'dt_done', 50, 4),
  step('both_approved', 'Fully accepted', 200, 80, 'dt_done', 40, 3),
]
const FUNNEL = { steps: STEPS, bottleneck: 'cra_approved' }
const group = (a, b) => ({ max: a[0].value, top: a, bottom: b })
const row = (rank, key, name, value) => ({ rank, key, name, value })
const DATA = {
  generated_at: '2026-12-14T05:10:00+00:00',
  month: { label: 'Azar 1405', day: 23, days: 30 },
  strip: [
    { key: 'on_air', label: 'On air', now: 120, ref: 100, delta: 20, series: [5, 6, 7, 8, 9, 120] },
    { key: 'dt_done', label: 'Drive Test', now: 80, ref: 80, delta: 0, series: [1, 2, 3, 4, 5, 80] },
    { key: 'ict_approved', label: 'ICT approved', now: 40, ref: null, delta: null, series: [null, null, null, 3, 4, 40] },
    { key: 'cra_approved', label: 'CRA approved', now: 30, ref: 60, delta: -50, series: [null, null, null, 3, 4, 30] },
  ],
  funnel: FUNNEL,
  provinces: {
    number: group([row(1, 'تهران', 'Tehran', 90), row(2, 'فارس', 'Fars', 70), row(3, 'قم', 'Qom', 60)],
      [row(29, 'ایلام', 'Ilam', 5), row(30, 'یزد', 'Yazd', 3), row(31, 'سمنان', 'Semnan', 1)]),
    rate: group([row(1, 'قم', 'Qom', 80.4), row(2, 'تهران', 'Tehran', 70), row(3, 'فارس', 'Fars', 66)],
      [row(29, 'ایلام', 'Ilam', 9), row(30, 'یزد', 'Yazd', 6), row(31, 'سمنان', 'Semnan', 2)]),
  },
  subscribed: false,
}

beforeEach(() => {
  vi.clearAllMocks()
  globalThis.ResizeObserver = class {
    constructor(cb) { this.cb = cb }
    observe() { this.cb([{ contentRect: { width: 1000, height: 420 } }]) }
    disconnect() {}
  }
})

describe('the rules', () => {
  it('lays ICT and CRA out as two branches that rejoin', () => {
    const { bars, ribbons } = layout(STEPS, 1000, 420)
    const at = Object.fromEntries(bars.map((b) => [b.step.key, b]))
    expect(at.ict_approved.x).toBe(at.cra_approved.x)
    expect(at.ict_approved.cy).toBeLessThan(at.dt_done.cy)
    expect(at.cra_approved.cy).toBeGreaterThan(at.dt_done.cy)
    expect(at.both_approved.cy).toBe(at.dt_done.cy)
    expect(ribbons.map((r) => r.key)).toContain('dt_done-cra_approved')
    expect(at.dt_done.h / at.assigned.h).toBeCloseTo(0.5)
  })

  it('says the pass rate, the tooltip and the pill in words', () => {
    expect(passText(STEPS[1])).toBe('70% of all villages')
    expect(passText(STEPS[5])).toBe('40% of drive-tested')
    expect(passText(STEPS[0])).toBeNull()
    expect(tipLines(STEPS[2], 1000)).toEqual(['500 villages', '50% of all villages', '71% of on air', '9 this month'])
    expect(pill(20)).toMatchObject({ up: true, text: '20%', label: 'Up 20% on last month' })
    expect(pill(-50)).toMatchObject({ up: false, label: 'Down 50% on last month' })
    expect(pill(null)).toBeNull()
  })

  it('draws an unrecorded month as no bar and a small province as a visible one', () => {
    expect(sparkHeights([null, 5, 10])).toEqual([0, 50, 100])
    expect(barWidth(1, 1000)).toBe(3)
    expect(barWidth(50, 100)).toBe(50)
  })
})

describe('the funnel', () => {
  const draw = () => render(<MemoryRouter><Funnel funnel={FUNNEL} /></MemoryRouter>)

  it('has one link per step, to the right Insights page, naming its figures', () => {
    draw()
    const links = screen.getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/reports/drive-test', '/reports/drive-test', '/reports/drive-test',
      '/reports/acceptance', '/reports/acceptance', '/reports/acceptance',
    ])
    expect(links[0]).toHaveAccessibleName('Assigned: 1,000 villages. Open in Insights')
    expect(links[1]).toHaveAccessibleName('On air: 700 villages, 70% of all villages, 12 this month. Open in Insights')
    expect(links[4]).toHaveAccessibleName(/CRA approved: 250 villages, 25% of all villages, 50% of drive-tested, 4 this month/)
  })

  it('shows villages everywhere and sites only under assigned, on air and Drive Test', () => {
    const { container } = draw()
    expect([...container.querySelectorAll('.rt-st')].map((t) => t.textContent)).toEqual(['400 sites', '300 sites', '220 sites'])
    expect([...container.querySelectorAll('.rt-vv')].map((t) => t.textContent)).toHaveLength(6)
  })

  it('marks the bottleneck once, on the weakest step, with a chip', () => {
    const { container } = draw()
    expect(container.querySelectorAll('.rt-worst')).toHaveLength(1)
    expect(screen.getAllByText('Bottleneck')).toHaveLength(1)
  })

  it('draws bars in proportion to villages', () => {
    const { container } = draw()
    const heights = [...container.querySelectorAll('.rt-bar')].map((r) => Number(r.getAttribute('height')))
    expect(heights[2] / heights[0]).toBeCloseTo(0.5)
  })

  it('opens a tooltip with the four figures on hover', () => {
    draw()
    fireEvent.mouseMove(screen.getAllByRole('link')[2], { clientX: 100, clientY: 100 })
    const tip = screen.getByRole('tooltip')
    expect(within(tip).getByText('500 villages')).toBeInTheDocument()
    expect(within(tip).getByText('9 this month')).toBeInTheDocument()
  })
})

describe('the page', () => {
  const open = () => render(<MemoryRouter><RolloutToday /></MemoryRouter>)

  beforeEach(() => {
    api.get.mockResolvedValue({ data: DATA })
  })

  it('shows the month, four tiles with their change, and hides a change it cannot compare', async () => {
    open()
    expect(await screen.findByRole('heading', { level: 1, name: 'Rollout today' })).toBeInTheDocument()
    expect(screen.getByText('Azar 1405, day 23 of 30. Updated 08:40')).toBeInTheDocument()
    expect(screen.getByLabelText('Up 20% on last month')).toBeInTheDocument()
    expect(screen.getByLabelText('Down 50% on last month')).toBeInTheDocument()
    // 0% is shown as a change; no previous data shows none at all.
    expect(screen.getAllByLabelText(/on last month$/)).toHaveLength(3)
    expect(screen.getByLabelText(/ICT approved, last six months: not recorded, not recorded/)).toBeInTheDocument()
  })

  it('lists the best and worst three provinces by number or by share, each opening the Map', async () => {
    open()
    const links = async (name) => within(await screen.findByRole('region', { name })).getAllByRole('link')
    expect((await links('Highest')).map((a) => a.textContent)).toEqual(['1Tehran90', '2Fars70', '3Qom60'])
    expect((await links('Lowest'))[2]).toHaveTextContent('31Semnan1')
    fireEvent.click(screen.getByRole('button', { name: 'Share' }))
    expect((await links('Highest'))[0]).toHaveTextContent('1Qom80%')
    expect((await links('Lowest'))[0]).toHaveAttribute('href', `/reports/map?province=${encodeURIComponent('ایلام')}`)
  })

  it('turns the Monday email on and off', async () => {
    api.put.mockResolvedValueOnce({ data: { subscribed: true } }).mockResolvedValueOnce({ data: { subscribed: false } })
    open()
    const button = await screen.findByRole('button', { name: 'Send me this every Monday' })
    expect(button).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(button)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Every Monday, 08:00' })).toHaveAttribute('aria-pressed', 'true'))
    expect(api.put).toHaveBeenCalledWith('/kpi/rollout/subscription', { subscribed: true })
    expect(toast.success).toHaveBeenCalledWith('Every Monday, 08:00')
    fireEvent.click(screen.getByRole('button', { name: 'Every Monday, 08:00' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send me this every Monday' })).toHaveAttribute('aria-pressed', 'false'))
  })

  it('says so when the toggle fails and keeps the old state', async () => {
    api.put.mockRejectedValueOnce({ response: { data: { detail: 'No.' } } })
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Send me this every Monday' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(screen.getByRole('button', { name: 'Send me this every Monday' })).toHaveAttribute('aria-pressed', 'false')
  })
})

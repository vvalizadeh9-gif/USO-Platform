// Insights › Map (UEP-48): what the redesigned map draws and how it answers.
//   * one map at a time: 31 provinces on ICT, 9 CRA regions on CRA;
//   * the join to the API is the province's Persian name;
//   * a low-sample shape is hatched, not coloured;
//   * the legend counts each band and, on click, isolates it;
//   * a click lifts the shape and opens it in the panel; ‹ › step to the next
//     lower or higher rate; ×, a second click and Esc clear it;
//   * nothing picked, the panel ranks every shape, lowest first.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import iranMap from './iranMap.json'

vi.mock('../../../api/client', () => ({ default: { get: vi.fn() } }))
const CoverageMap = (await import('./CoverageMap.jsx')).default

const f = (sites, villages) => ({ sites, villages })
const detail = () => ({
  delivery: { assigned: f(150, 480), on_air: f(140, 450), dt: f(130, 403) },
  ict: { approved: f(90, 285), pending: f(40, 118) },
  cra: { approved: f(60, 201), pending: f(70, 202) },
  both: { approved: f(40, 150) },
})
const fig = (stopped, reached, low = false) => ({
  stopped, reached, low_sample: low, sites: { approved: 1, reached: 2 },
  approval_rate: reached ? ((reached - stopped) * 100) / reached : null,
})

/** The server's rank: lowest first among the compared shapes. */
function rank(rows) {
  for (const key of ['onair', 'dt', 'ict', 'cra', 'both']) {
    const compared = rows.filter((r) => r[key].reached && !r[key].low_sample)
      .sort((a, b) => a[key].approval_rate - b[key].approval_rate)
    rows.forEach((r) => {
      const at = compared.indexOf(r)
      r[key].rank = at < 0 ? null : at + 1
      r[key].of = compared.length
    })
  }
  return rows
}

const QOM = 'قم'

// Province i approves (100 - i)% on ICT; Qom has too few to compare.
function payload() {
  const provinces = rank(Object.entries(iranMap.provinces).map(([key, shape], i) => ({
    key, name: shape.en, region: shape.region, provinces: [],
    ict: key === QOM ? fig(0, 3, true) : fig(i, 100),
    cra: fig(40, 80), dt: fig(10, 90), both: fig(50, 100), onair: fig(5, 95),
    detail: detail(),
  })))
  const regions = rank(Object.keys(iranMap.regions).map((name, i) => ({
    name, provinces: provinces.filter((p) => p.region === name).map((p) => p.key),
    ict: fig(10, 100), cra: fig(10 * i, 100), dt: fig(10, 100), both: fig(10, 100), onair: fig(10, 100), detail: detail(),
  })))
  return { scoped: false, low_sample_threshold: 10, national: { onair: 90, dt: 80, ict: 64, cra: 70, both: 50 }, total: { detail: detail(), onair: fig(10, 100), dt: fig(20, 100), ict: fig(36, 100), cra: fig(30, 100), both: fig(50, 100) }, provinces, regions }
}

const shapes = (map) => screen.getByTestId(`cov-map-${map}`).querySelectorAll('path[data-shape]')
const shape = (map, id) => screen.getByTestId(`cov-map-${map}`).querySelector(`[data-shape="${id}"]`)
const panel = () => screen.getByRole('region', { name: /detail$/ })
const last = Object.entries(iranMap.provinces).at(-1)

describe('the map', () => {
  it('draws one map at a time: 31 provinces on ICT, 9 regions on CRA', () => {
    const { rerender } = render(<CoverageMap data={payload()} map="ict" />)
    expect(shapes('ict')).toHaveLength(31)
    rerender(<CoverageMap data={payload()} map="cra" />)
    expect(shapes('cra')).toHaveLength(9)
    expect(screen.queryByTestId('cov-map-ict')).toBeNull()
  })

  it('hatches a low sample and colours the rest by band', () => {
    render(<CoverageMap data={payload()} map="ict" />)
    expect(shape('ict', QOM).dataset.state).toBe('hatched')
    expect(shape('ict', 'تهران').dataset.state).toBe('coloured')
    expect(shape('ict', 'تهران').getAttribute('class')).toContain('cov-f5')
  })

  it('states the finding in the title', () => {
    render(<CoverageMap data={payload()} map="ict" />)
    expect(screen.getByTestId('map-finding')).toHaveTextContent(
      `ICT: 64% approved nationally; ${last[1].en} lowest at 70%`)
  })

  it('counts each band in the legend and isolates one on click', async () => {
    render(<CoverageMap data={payload()} map="ict" />)
    const legend = screen.getByRole('group', { name: 'Approval rate bands' })
    const top = within(legend).getByRole('button', { name: /^85%\+: \d+ provinces$/ })
    await userEvent.click(top)
    expect(screen.getByTestId('cov-map-ict').querySelector('svg').dataset.band).toBe('5')
    await userEvent.click(top)
    expect(screen.getByTestId('cov-map-ict').querySelector('svg').dataset.band).toBeUndefined()
  })
})

describe('picking a shape', () => {
  it('lists every shape on the All tab, lowest first, and opens one on click', async () => {
    render(<CoverageMap data={payload()} map="ict" />)
    await userEvent.click(screen.getByRole('tab', { name: /^All 31 provinces/ }))
    const rows = screen.getAllByRole('row')
    expect(rows.some((r) => r.textContent.startsWith('National'))).toBe(true)
    const body = rows.filter((r) => r.querySelector('.mp-rowb'))
    expect(body[0]).toHaveTextContent(last[1].en)
    await userEvent.click(within(body[0]).getByRole('button'))
    expect(panel()).toHaveTextContent('#1 of 30, lowest first')
  })

  it('sorts the All tab by a clicked header', async () => {
    render(<CoverageMap data={payload()} map="ict" />)
    await userEvent.click(screen.getByRole('tab', { name: /^All 31/ }))
    const head = screen.getByRole('columnheader', { name: /^%/ })
    expect(head).toHaveAttribute('aria-sort', 'ascending')
    await userEvent.click(within(head).getByRole('button'))
    expect(head).toHaveAttribute('aria-sort', 'descending')
  })

  it('lifts the picked shape; ‹ › step by rate; Esc and × clear', async () => {
    render(<CoverageMap data={payload()} map="ict" />)
    await userEvent.click(shape('ict', 'تهران'))
    expect(shape('ict', 'تهران')).toHaveAttribute('aria-pressed', 'true')
    expect(panel()).toHaveTextContent('Tehran')
    const side = screen.getByRole('complementary', { name: 'Detail' })
    expect(side).toHaveTextContent('Drive test done')
    expect(side).toHaveTextContent(/vs national/)
    expect(side).toHaveTextContent('Approved by both')
    const before = panel().textContent.match(/#(\d+) of/)[1]
    await userEvent.click(screen.getByRole('button', { name: 'Previous, lower rate' }))
    expect(panel().textContent).toContain(`#${Number(before) - 1} of`)
    await userEvent.click(screen.getByRole('button', { name: 'Next, higher rate' }))
    expect(panel().textContent).toContain(`#${before} of`)
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: /detail$/ })).toBeNull()
    await userEvent.click(shape('ict', 'تهران'))
    await userEvent.click(screen.getByRole('button', { name: 'Clear selection' }))
    expect(screen.queryByRole('region', { name: /detail$/ })).toBeNull()
  })

  it('does not step past the lowest', async () => {
    render(<CoverageMap data={payload()} map="ict" />)
    await userEvent.click(shape('ict', last[0]))
    expect(screen.getByRole('button', { name: 'Previous, lower rate' })).toBeDisabled()
  })

  it('switches maps at once and clears the pick', async () => {
    const { rerender } = render(<CoverageMap data={payload()} map="ict" />)
    await userEvent.click(shape('ict', 'تهران'))
    rerender(<CoverageMap data={payload()} map="cra" />)
    expect(screen.getByTestId('cov-map-cra')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /detail$/ })).toBeNull()
  })
})

describe('the four tabs (UEP-63)', () => {
  it('draws Drive test and ICT + CRA by province, with their own finding', () => {
    for (const [key, text] of [['dt', /Drive test: 80% done nationally/], ['both', /ICT \+ CRA: 50% approved nationally/]]) {
      const { unmount } = render(<CoverageMap data={payload()} map={key} />)
      expect(shapes(key)).toHaveLength(31)
      expect(screen.getByTestId('map-finding')).toHaveTextContent(text)
      unmount()
    }
  })
})

describe('the left column (UEP-71)', () => {
  it('has an On air layer that counts on-air sites over assigned', () => {
    render(<CoverageMap data={payload()} map="onair" />)
    expect(shapes('onair')).toHaveLength(31)
    expect(screen.getByTestId('map-finding')).toHaveTextContent(/On air: 90% on air nationally/)
  })

  it('asks for a layer, and for Show and As, through the callbacks', async () => {
    const onMap = vi.fn()
    const onMeasure = vi.fn()
    render(<CoverageMap data={payload()} map="dt" measure="done_pct" onMap={onMap} onMeasure={onMeasure} />)
    const layers = within(screen.getByRole('group', { name: 'Layer' }))
    await userEvent.click(layers.getByRole('button', { name: /^CRA/ }))
    expect(onMap).toHaveBeenCalledWith('cra')
    await userEvent.click(within(screen.getByRole('group', { name: 'Show' })).getByRole('button', { name: 'Pending' }))
    expect(onMeasure).toHaveBeenCalledWith('pending_pct')
    await userEvent.click(within(screen.getByRole('group', { name: 'As' })).getByRole('button', { name: 'Qty' }))
    expect(onMeasure).toHaveBeenCalledWith('done_qty')
  })

  it('offers PDF and Excel export', () => {
    render(<CoverageMap data={payload()} map="dt" />)
    const exp = within(screen.getByRole('group', { name: 'Export this screen' }))
    expect(exp.getByRole('button', { name: 'PDF' })).toBeInTheDocument()
    expect(exp.getByRole('button', { name: 'Excel' })).toBeInTheDocument()
  })
})

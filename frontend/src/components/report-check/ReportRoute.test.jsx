import { act, fireEvent, render, within } from '@testing-library/react'
import axe from 'axe-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkOf } from '../../../e2e/dtAppFixtures.js'
import ReportRoute from './ReportRoute'

const ALL = ['2G', '3G', '4G']
const MB = 1048576
const village = (id, more) => ({ id, name: `Village ${id}`, state: 'none', ...more })
const checked = (id, low, more) => {
  const check = checkOf(ALL, low)
  return village(id, { state: check.status, file: `${id}.zip`, size: 25 * MB, check, ...more })
}
const SLOW = { '4G download, average': 3410, '4G download, minimum': 91.27 }

const draw = (rows, props) => {
  const page = (now) => <ReportRoute rows={now} technologies={ALL} editable {...props} />
  const view = render(page(rows))
  const root = view.container.querySelector('uep-report-route').shadowRoot
  return { root, ui: within(root), again: (now) => view.rerender(page(now)) }
}
const frames = (ms) => act(() => vi.advanceTimersByTimeAsync(ms))
const cells = (root) => [...root.querySelectorAll('.item')]
const values = (root) => cells(root).map((cell) => cell.querySelector('.value').textContent)
const problems = async (root) => {
  const { violations } = await axe.run(root.host, { rules: { region: { enabled: false }, 'color-contrast': { enabled: false }, 'heading-order': { enabled: false } } })
  return violations.map((v) => `${v.id}: ${v.nodes[0].html}`)
}

describe('uep-report-route', () => {
  it('shows the 12 items with their limits before there is a report', async () => {
    const { root, ui } = draw([village(1)])
    expect(ui.getByRole('heading', { name: '1 village to report' })).toBeInTheDocument()
    expect(cells(root).map((cell) => cell.querySelector('.limit').textContent)).toEqual([
      '≥ 97%', '≥ 97%', '≥ 97%', '≥ 90%', '≥ 1.5', '≥ 98%', '≥ 0.256', '≥ 97%', '≥ 90%', '≥ 5', '≥ 98%', '≥ 1'])
    expect(values(root).join('')).toBe('')
    expect(await problems(root)).toEqual([])
  })

  it('shows only the technologies the site was asked for', () => {
    const { ui } = draw([village(1)], { technologies: ['2G', '4G'] })
    expect(ui.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)).toEqual(['2G', '4G'])
  })

  it.each([[[]], [['2G/3G/4G']]])('still shows the result when the technologies of the site read %j', (technologies) => {
    const { root, ui } = draw([checked(1)], { technologies, editable: false, onDownload: () => {} })
    expect(ui.getByRole('heading', { name: 'All 12 items passed' })).toBeInTheDocument()
    expect(root.querySelector('.download')).toHaveTextContent('Download')
  })

  it('says that a report passed, item by item', async () => {
    const { root, ui } = draw([checked(1)])
    expect(ui.getByRole('heading', { name: 'All 12 items passed' })).toBeInTheDocument()
    expect(cells(root).every((cell) => cell.classList.contains('is-pass'))).toBe(true)
    expect(root.querySelector('.centre')).toHaveTextContent('12/12items passed')
    expect(await problems(root)).toEqual([])
  })

  it('says what failed, with its value and its limit', async () => {
    const { root, ui } = draw([checked(1, SLOW)])
    expect(ui.getByRole('heading', { name: '2 items failed' })).toBeInTheDocument()
    expect(root.querySelector('.band p')).toHaveTextContent('4G average download is 3.41 Mbps, needs 5 Mbps, and 1 more')
    expect(cells(root).filter((cell) => cell.classList.contains('is-fail')).map((cell) => cell.querySelector('.value').textContent)).toEqual(['3.41', '91.27%'])
    expect(root.querySelector('.centre')).toHaveTextContent('10/12')
    expect(await problems(root)).toEqual([])
  })

  it('never rounds a value up to its limit', () => {
    const { root } = draw([checked(1, { '2G signal level': 96.996, '3G upload, average': 255.9 })])
    expect(values(root)[0]).toBe('96.99%')
    expect(values(root)[6]).toBe('0.255')
  })

  it('has no village buttons for one village, and all of them for several', () => {
    expect(draw([checked(1)]).root.host).toHaveAttribute('single')
    const { root, ui } = draw([checked(1), checked(2, SLOW), village(3)])
    expect(root.host).not.toHaveAttribute('single')
    const press = (name) => fireEvent.click(ui.getByRole('button', { name }))
    // The village that failed is opened first.
    expect(ui.getByRole('button', { name: /^Village 2/ })).toHaveAttribute('aria-pressed', 'true')
    expect(values(root)[9]).toBe('3.41')
    press(/^Village 1/)
    expect(values(root)[9]).toBe('23.88')
    press(/^Village 3/)
    expect(values(root).join('')).toBe('')
    press('All')
    expect(values(root)[9]).toBe('3.41')
  })

  it('lets a coordinator open a report and download the result, not change it', () => {
    const [onOpen, onDownload] = [vi.fn(), vi.fn()]
    const { ui } = draw([checked(1, {}, { state: 'done', canOpen: true })], { editable: false, onOpen, onDownload })
    fireEvent.click(ui.getByRole('button', { name: 'Open report: Village 1' }))
    fireEvent.click(ui.getByRole('button', { name: 'Download result' }))
    expect(onOpen).toHaveBeenCalledWith(1)
    expect(onDownload).toHaveBeenCalledOnce()
    expect(ui.queryByRole('button', { name: /^Add|^Replace|^Remove/ })).toBeNull()
    fireEvent.click(ui.getByRole('button', { name: 'About this check' }))
    expect(ui.getByText('Reza Karimi')).toBeInTheDocument()
    expect(ui.getByText('Call setup success rate')).toBeInTheDocument()
  })
})

describe('an upload of now', () => {
  const upload = (more) => village(1, { state: 'sending', run: 1, file: '1.zip', size: 25 * MB, ...more })
  const answered = checked(1, {}, { run: 1 })
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('shows its percentage, then one item after the other', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    const { root, ui, again } = draw([upload({ sent: 10 * MB, secondsLeft: 12 })])
    await frames(2000)
    expect(root.querySelector('.centre')).toHaveTextContent('40%uploaded')
    expect(root.querySelector('.band p')).toHaveTextContent('10.0 of 25.0 MB, 12 s left')
    again([upload({ sent: 20 * MB })])
    await frames(2000)
    expect(root.querySelector('.centre')).toHaveTextContent('80%uploaded')
    again([answered])
    await frames(1300)
    const known = values(root).filter(Boolean).length
    expect(known).toBeGreaterThan(0)
    expect(known).toBeLessThan(12)
    await frames(2000)
    expect(ui.getByRole('heading', { name: 'All 12 items passed' })).toBeInTheDocument()
  })

  it('says why the report of another village was refused, and checks nothing', async () => {
    const { root, ui, again } = draw([upload({ sent: 25 * MB })])
    again([upload({ state: 'refused', error: 'This report is for village 9999.' })])
    await frames(200)
    expect(ui.getByRole('heading', { name: 'Report not accepted' })).toBeInTheDocument()
    expect(root.querySelector('.band p')).toHaveTextContent('This report is for village 9999.')
    expect(root.querySelector('.band')).toHaveClass('is-bad')
    expect(root.querySelector('.centre')).toHaveTextContent('0/12items checked')
    expect(ui.getByRole('button', { name: 'Replace: Village 1' })).toBeInTheDocument()
  })

  it('is told to a screen reader at least every ten seconds', async () => {
    const { root, again } = draw([upload({ sent: 0 })])
    await frames(100)
    again([upload({ sent: 10 * MB })])
    await frames(10100)
    expect(root.querySelector('[role=status]')).toHaveTextContent('Uploading')
    expect(root.querySelector('[role=status]')).toHaveTextContent('40%')
  })

  it('has its result at once when motion is reduced', async () => {
    const { root, ui, again } = draw([upload({ sent: 0 })])
    again([answered])
    await frames(40)
    expect(ui.getByRole('heading', { name: 'All 12 items passed' })).toBeInTheDocument()
    expect(root.querySelector('.scene')).toHaveClass('is-still')
  })
})

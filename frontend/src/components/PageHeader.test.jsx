// UEP-47: the one 52px page header (Design C). Slot order, inline tabs, the
// filter popover (instant apply, Reset, Esc), the scope summary and the old
// `filters` prop.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { scopeFilters } from '../pages/drivetest/dashboard/scopeFilters'
import { ShellContext } from '../shell/shellContext'
import PageHeader, { HeaderCount } from './PageHeader'

vi.mock('../api/client', () => ({ default: { get: vi.fn(() => Promise.resolve({ data: {} })) } }))

const read = (name) => readFileSync(resolve(process.cwd(), 'src/styles', name), 'utf-8')
const SHELL = { apps: [], crumbs: [{ label: 'Insights', to: '/reports/drive-test' }], registerHeader: () => () => {} }
const inShell = (ui) => render(<MemoryRouter><ShellContext.Provider value={SHELL}>{ui}</ShellContext.Provider></MemoryRouter>)

const DATA = {
  today: { year: 1405 },
  provinces: [{ id: 1, name: 'Tehran' }, { id: 2, name: 'Fars' }],
  contractors: [{ id: 7, name: 'Kavir Towers' }],
}
const YEARS = ['1405', '1404']

/** A dashboard-like page: scope state behind the real scopeFilters. */
function Scoped({ legacy }) {
  const [scope, setScopeState] = useState({ year: null, provinceId: null, contractorId: null })
  const [unit, setUnit] = useState('villages')
  const shown = { ...scope, year: scope.year ?? '1405' }
  const setScope = (patch) => setScopeState((s) => ({ ...s, ...patch }))
  const filters = scopeFilters({
    data: DATA, scope: shown, setScope, unit, setUnit, years: YEARS,
    units: ['villages', 'sites'], currentYear: '1405', showContractor: true,
  })
  return (
    <PageHeader
      title="Acceptance"
      note="Totals as of today"
      tabs={<div role="tablist" aria-label="Streams"><button role="tab" aria-selected="true">ICT</button></div>}
      filters={legacy}
      {...filters}
      actions={<button type="button" aria-label="Export">⤓</button>}
    />
  )
}

const filterButton = () => screen.getByRole('button', { name: /^Filters:/ })

describe('PageHeader', () => {
  it('renders the slots in order: title, tabs, search, filters, actions', () => {
    const { container } = inShell(<Scoped />)
    const slots = [...container.querySelectorAll('header > [data-slot]')].map((el) => el.dataset.slot)
    expect(slots).toEqual(['title', 'tabs', 'search', 'filters', 'actions'])
    expect(screen.getByRole('heading', { level: 1, name: 'Acceptance' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toHaveTextContent('Insights/Totals as of today')
    expect(screen.getByRole('combobox', { name: /Search sites/ })).toBeInTheDocument()
  })

  it('keeps the tabs inline, in one 52px row', () => {
    const { container } = inShell(<Scoped />)
    const header = container.querySelector('header.uep-page-header')
    expect(header.querySelector(':scope > [data-slot="tabs"] [role="tablist"]')).toBeInTheDocument()
    const css = read('chrome.css')
    expect(css).toMatch(/\.uep-page-header \{[^}]*height: var\(--uep-chrome-header\);/)
    expect(read('uep-tokens.css')).toMatch(/--uep-chrome-header: 52px;/)
    expect(css).not.toMatch(/has-tabs/)
  })

  it('opens the filter popover, applies a pill at once, resets, and Esc returns focus', () => {
    inShell(<Scoped />)
    const button = filterButton()
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    const panel = screen.getByRole('dialog', { name: 'Filters' })
    expect(button).toHaveAttribute('aria-controls', panel.id)
    expect(panel).toContainElement(document.activeElement)

    const province = within(panel).getByRole('group', { name: 'Province' })
    fireEvent.click(within(province).getByRole('button', { name: 'Fars' }))
    expect(within(province).getByRole('button', { name: 'Fars' })).toHaveAttribute('aria-pressed', 'true')
    expect(filterButton()).toHaveTextContent('Fars')

    fireEvent.click(within(panel).getByRole('button', { name: 'Reset' }))
    expect(within(province).getByRole('button', { name: 'All provinces' })).toHaveAttribute('aria-pressed', 'true')

    act(() => { fireEvent.keyDown(document, { key: 'Escape' }) })
    expect(screen.queryByRole('dialog', { name: 'Filters' })).toBeNull()
    expect(document.activeElement).toBe(filterButton())
  })

  it('summarises the current filters, the changed ones in bold', () => {
    inShell(<Scoped />)
    const text = () => filterButton().querySelector('.uep-ph-filter-text')
    expect(text()).toHaveTextContent('1405 · Villages · All provinces · All contractors')
    expect(text().querySelector('b')).toBeNull()
    fireEvent.click(filterButton())
    fireEvent.click(screen.getByRole('button', { name: 'Sites' }))
    fireEvent.click(screen.getByRole('button', { name: '1404' }))
    expect(text()).toHaveTextContent('1404 · Sites · All provinces · All contractors')
    expect([...text().querySelectorAll('b')].map((b) => b.textContent)).toEqual(['1404', 'Sites'])
    expect(filterButton()).toHaveAttribute('title', '1404 · Sites · All provinces · All contractors')
  })

  it('still draws the old `filters` node, between Tabs and Search', () => {
    const { container } = inShell(<Scoped legacy={<span>scope</span>} />)
    const slots = [...container.querySelectorAll('header > [data-slot]')].map((el) => el.dataset.slot)
    expect(slots.slice(1, 4)).toEqual(['tabs', 'legacy-filters', 'search'])
    expect(container.querySelector('[data-slot="legacy-filters"]')).toHaveTextContent('scope')
  })

  it('leads with "224 waiting · 26 late", late only above zero', () => {
    const { container, rerender } = render(<PageHeader title="Filing" count={<HeaderCount waiting={224} late={26} />} />)
    expect(container.querySelector('.uep-page-header-count')).toHaveTextContent('224 waiting · 26 late')
    expect(screen.getByText('26 late')).toHaveClass('uep-page-header-late')
    rerender(<PageHeader title="Filing" count={<HeaderCount waiting={5} late={0} />} />)
    expect(container.querySelector('.uep-page-header-count')).toHaveTextContent(/^5 waiting$/)
  })
})

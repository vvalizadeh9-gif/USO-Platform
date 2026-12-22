// UEP-83: every step of the Drive test app shows how much waits in it, as
// Home counts it.
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AppRail from './AppRail'
import { appCount, appsFor } from './appRegistry'
import { userWithAccess } from '../test/seededAccess'

const FEED = { items: [], unread_count: 3, enabled: true }
vi.mock('../api/client', () => ({ default: { get: vi.fn(() => Promise.resolve({ data: FEED })), post: vi.fn() } }))
vi.mock('../context/ToastContext', () => ({ useToast: () => ({ error: vi.fn() }) }))
beforeEach(() => localStorage.clear())

const COUNTS = { hc_assign: 48, hc_review: 12, dt_assign: 38, dt_review: 7, hc_reroutes: 3, submit_to_ict: 9 }

describe('the Drive test rail', () => {
  it('shows what waits in every step', () => {
    const app = appsFor(userWithAccess({ role: { name: 'PM' } })).find((a) => a.id === 'drive-test')
    render(<MemoryRouter><AppRail app={app} activePage={app.pages[1]} counts={COUNTS} /></MemoryRouter>)
    expect(screen.getAllByRole('link', { name: /Assign/ }).map((link) => link.textContent)).toEqual([expect.stringContaining('48'), expect.stringContaining('38')])
    expect(screen.getByRole('link', { name: /Results/ })).toHaveTextContent('12')
    expect(screen.getByRole('link', { name: /Review/ })).toHaveTextContent('7')
    expect(screen.getByRole('link', { name: /Problematic/ })).toHaveTextContent('3')
    expect(screen.getByRole('link', { name: /Submissions/ })).toHaveTextContent('9')
    // Home still adds every queue up.
    expect(appCount(app, COUNTS)).toBe(48 + 12 + 38 + 7 + 3 + 9)
  })
})

// UEP-51: an app's pages hang under its name as one group, each with its icon.
describe('the Insights rail group', () => {
  it('lists the pages inside the app group, each with an icon and no letter tile', () => {
    const app = appsFor(userWithAccess({ role: { name: 'PM' } })).find((a) => a.id === 'insights')
    const { container } = render(<MemoryRouter><AppRail app={app} activePage={app.pages[0]} /></MemoryRouter>)
    const group = container.querySelector('.uep-rail-group')
    expect(within(group).getByText('Insights')).toBeInTheDocument()
    const links = within(group).getAllByRole('link')
    expect(links.length).toBe(app.pages.length)
    for (const link of links) expect(link.querySelector('.uep-rail-glyph svg')).not.toBeNull()
    expect(container.querySelector('.uep-rail-initial')).toBeNull()
  })
})

// UEP-37: the Filing badge is the contractors' work, so staff see it grey.
describe('the Acceptance rail', () => {
  const badge = (role, counts) => {
    const app = appsFor(userWithAccess({ role: { name: role } })).find((a) => a.id === 'acceptance')
    render(<MemoryRouter><AppRail app={app} activePage={app.pages[0]} counts={counts}
      late={counts} /></MemoryRouter>)
    return (name) => screen.getByRole('link', { name }).querySelector('.uep-rail-count')
  }

  it.each(['PM', 'Coordinator'])('greys Filing but not Validation for %s', (role) => {
    const count = badge(role, { ict_pending: 4, cra_pending: 6, ict_to_validate: 2 })
    expect(count(/ICT results/)).toHaveTextContent('4')
    expect(count(/ICT results/)).toHaveClass('is-muted')
    expect(count(/ICT results/)).not.toHaveClass('is-late')
    expect(count(/CRA results/)).toHaveClass('is-muted')
    expect(count(/ICT validation/)).not.toHaveClass('is-muted')
  })

  it('keeps a contractor’s Filing badge normal', () => {
    const count = badge('Contractor', { ict_case_filing: 3 })
    expect(count(/ICT results/)).toHaveTextContent('3')
    expect(count(/ICT results/)).not.toHaveClass('is-muted')
  })
})

// UEP-47: the rail holds all the app chrome and is always drawn on desktop.
describe('the Design C rail', () => {
  const user = { full_name: 'Vahid Valizadeh', role: { name: 'Coordinator' } }
  const single = { id: 'explorer', name: 'Explorer', color: '--uep-app-explorer', icon: 'search', pages: [{ id: 'list', label: 'Explorer', route: '/explorer' }] }
  const show = (app) => render(<MemoryRouter><AppRail app={app} activePage={app?.pages[0]} user={user} /></MemoryRouter>)

  it('renders for a single-page app, with no page list', () => {
    show(single)
    const rail = screen.getByRole('complementary', { name: 'Side bar' })
    expect(within(rail).getByRole('link', { name: 'UEP Home' })).toHaveAttribute('href', '/home')
    expect(within(rail).getByRole('button', { name: 'App launcher' })).toBeInTheDocument()
    expect(within(rail).getByText('Explorer')).toBeInTheDocument()
    expect(within(rail).queryByRole('navigation', { name: 'Explorer pages' })).toBeNull()
  })

  it('shows notifications, the theme switch and the account in the global block', async () => {
    render(<MemoryRouter><AppRail app={null} home user={user} /></MemoryRouter>)
    expect(await screen.findByRole('button', { name: /notification/i })).toHaveTextContent('3')
    const theme = screen.getByRole('button', { name: /Switch to (dark|light) theme/ })
    const before = theme.textContent
    fireEvent.click(theme)
    expect(theme.textContent).not.toBe(before)
    expect(document.body.classList.contains(before === 'Dark theme' ? 'dark' : 'light')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }))
    expect(screen.getByRole('dialog', { name: 'Account' })).toHaveTextContent('Vahid Valizadeh')
  })

  // UEP-49 §3: Home lists only Home and starts collapsed; an app lists Home,
  // then its own pages; the open rail has a Light | Dark switch.
  it('on Home starts collapsed and lists only Home, until the user opens it', () => {
    render(<MemoryRouter><AppRail app={null} home user={user} /></MemoryRouter>)
    const rail = screen.getByRole('complementary', { name: 'Side bar' })
    expect(rail).toHaveClass('is-collapsed')
    expect(within(rail).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
    expect(within(rail).queryByRole('navigation')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Expand the side bar' }))
    expect(rail).not.toHaveClass('is-collapsed')
    const theme = within(rail).getByRole('group', { name: 'Theme' })
    fireEvent.click(within(theme).getByRole('button', { name: 'Dark' }))
    expect(within(theme).getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true')
    expect(document.body.classList.contains('dark')).toBe(true)
  })

  it('inside an app lists Home first, then the app’s pages as plain rows', () => {
    const app = appsFor(userWithAccess({ role: { name: 'PM' } })).find((a) => a.id === 'drive-test')
    render(<MemoryRouter><AppRail app={app} activePage={app.pages[0]} user={user} /></MemoryRouter>)
    const rail = screen.getByRole('complementary', { name: 'Side bar' })
    expect(within(rail).getAllByRole('link')[1]).toHaveAccessibleName('Home')
    expect(within(rail).getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current')
    expect(rail.querySelector('.uep-rail-tile')).toBeNull()
  })

  it('collapses to icons with tooltips, and remembers the pick', () => {
    const app = appsFor(userWithAccess({ role: { name: 'PM' } })).find((a) => a.id === 'drive-test')
    render(<MemoryRouter><AppRail app={app} activePage={app.pages[0]} user={user} /></MemoryRouter>)
    const rail = screen.getByRole('complementary', { name: 'Side bar' })
    expect(rail).not.toHaveClass('is-collapsed')
    fireEvent.click(screen.getByRole('button', { name: 'Collapse the side bar' }))
    expect(rail).toHaveClass('is-collapsed')
    expect(localStorage.getItem('uep-rail')).toBe('collapsed')
    for (const link of within(rail).getAllByRole('link')) expect(link).toHaveAttribute('data-tip')
    // The labels stay for screen readers.
    expect(screen.getByRole('link', { name: /Problematic/ })).toHaveAttribute('data-tip', 'Problematic')
  })
})

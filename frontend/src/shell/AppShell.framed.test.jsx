// UEP-75: a page in the UEP design system's own frame has the Insights side
// bar in place of the rail, draws its own top bar, and is light only.
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AppShell from './AppShell'
import { THEME_KEY } from './theme'
import { userWithAccess } from '../test/seededAccess'

const as = (name) => userWithAccess({ full_name: 'Test User', role: { name } })
let user = as('PM')
vi.mock('../api/client', () => ({ default: { get: () => Promise.resolve({ data: { subscribed: true } }), put: vi.fn() } }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user, logout: vi.fn(), mustChangePassword: false }) }))
vi.mock('../context/ToastContext', () => ({ useToast: () => ({ error: vi.fn() }) }))
vi.mock('../components/NotificationCenter', () => ({ default: () => null }))
vi.mock('./HomeData', () => ({ useHomeData: () => ({ data: null, counts: {}, late: {} }) }))
vi.mock('./useAdminToday', () => ({ useAdminToday: () => ({ data: null, error: null, reload: () => {} }) }))
vi.mock('./useSessionKeepAlive', () => ({ useSessionKeepAlive: () => {} }))

const draw = (path) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route element={<AppShell />}>
        <Route path="*" element={<p>The page</p>} />
      </Route>
    </Routes>
  </MemoryRouter>,
)

describe('the shell around a framed page', () => {
  beforeEach(() => {
    localStorage.setItem(THEME_KEY, 'dark')
    user = as('PM')
  })

  it('lists the Insights pages, marks the open one, and is light', () => {
    draw('/reports/acceptance')
    const bar = screen.getByRole('complementary', { name: 'Side bar' })
    expect(bar).toHaveClass('ik-side')
    expect(within(bar).getByRole('link', { current: 'page' })).toHaveTextContent('Acceptance')
    expect(within(bar).getByRole('link', { name: 'Drive test' })).toHaveAttribute('href', '/reports/drive-test')
    expect(document.body).toHaveClass('light')
    expect(localStorage.getItem(THEME_KEY)).toBe('dark')
  })

  // UEP-102: the yellow side bar is the Viewer's only.
  it('gives a Viewer the pages under their questions, with the Monday email', async () => {
    user = as('Viewer')
    draw('/reports/status')
    const bar = screen.getByRole('complementary', { name: 'Side bar' })
    expect(bar).toHaveClass('is-told')
    expect(within(bar).getByRole('link', { current: 'page' })).toHaveAccessibleName('Status Why villages wait')
    expect(await within(bar).findByRole('switch', { name: /Monday email/ })).toBeChecked()
  })

  it.each(['PM', 'Coordinator', 'Contractor', 'RegionalManager'])('gives %s the plain side bar', (role) => {
    user = as(role)
    draw('/reports/status')
    const bar = screen.getByRole('complementary', { name: 'Side bar' })
    expect(bar.className).toBe('ik-side')
    expect(within(bar).getByRole('link', { current: 'page' })).toHaveAccessibleName('Status')
    expect(within(bar).queryByRole('switch')).toBeNull()
  })

  it('keeps the Monday email for a PM who opens Rollout today', async () => {
    draw('/rollout')
    expect(await screen.findByRole('switch', { name: /Monday email/ })).toBeChecked()
    expect(screen.getByRole('complementary', { name: 'Side bar' })).not.toHaveClass('is-told')
  })

  it.each(['/explorer', '/explorer/sites/7'])('has the stages in the side bar on %s, and is light', (path) => {
    draw(path)
    const bar = screen.getByRole('complementary', { name: 'Side bar' })
    expect(bar).toHaveTextContent(/All sites.*By stage.*Not on air.*Accepted/)
    expect(document.body).toHaveClass('light')
  })

  it('leaves the other pages as they were', () => {
    draw('/guide')
    expect(screen.getByRole('complementary', { name: 'Side bar' })).not.toHaveClass('ik-side')
    expect(document.body).toHaveClass('dark')
  })
})

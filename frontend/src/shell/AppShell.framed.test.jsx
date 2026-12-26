// UEP-75: a page in the UEP design system's own frame has the Insights side
// bar in place of the rail, draws its own top bar, and is light only.
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AppShell from './AppShell'
import { THEME_KEY } from './theme'
import { userWithAccess } from '../test/seededAccess'

const user = userWithAccess({ full_name: 'Test User', role: { name: 'PM' } })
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
  beforeEach(() => localStorage.setItem(THEME_KEY, 'dark'))

  it('lists the Insights pages, marks the open one, and is light', () => {
    draw('/reports/acceptance')
    const bar = screen.getByRole('complementary', { name: 'Side bar' })
    expect(bar).toHaveClass('ik-side')
    expect(within(bar).getByRole('link', { current: 'page' })).toHaveTextContent('Acceptance')
    expect(within(bar).getByRole('link', { name: 'Drive test Tested and waiting' })).toHaveAttribute('href', '/reports/drive-test')
    expect(document.body).toHaveClass('light')
    expect(localStorage.getItem(THEME_KEY)).toBe('dark')
  })

  it.each(['/explorer', '/explorer/sites/7'])('has no side bar on %s, and is light', (path) => {
    draw(path)
    expect(screen.queryByRole('complementary', { name: 'Side bar' })).toBeNull()
    expect(document.body).toHaveClass('light')
  })

  it('leaves the other pages as they were', () => {
    draw('/guide')
    expect(screen.getByRole('complementary', { name: 'Side bar' })).not.toHaveClass('ik-side')
    expect(document.body).toHaveClass('dark')
  })
})

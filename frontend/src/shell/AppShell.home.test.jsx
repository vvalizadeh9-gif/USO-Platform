// UEP-73: Home has no side bar and no page header, and is light only; the
// stored theme and the side bar are back on every other page.
import { fireEvent, render, screen } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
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
        <Route path="/home" element={<Link to="/admin/province-owners">Go to Province owners</Link>} />
        <Route path="/admin/province-owners" element={<Link to="/home">Go to Home</Link>} />
      </Route>
    </Routes>
  </MemoryRouter>,
)

const rail = () => screen.queryByRole('complementary', { name: 'Side bar' })

describe('the shell around Home', () => {
  beforeEach(() => localStorage.setItem(THEME_KEY, 'dark'))

  it('Home: no side bar, no page header, light', () => {
    draw('/home')
    expect(rail()).toBeNull()
    expect(screen.queryByTestId('shell-header')).toBeNull()
    expect(document.body).toHaveClass('light')
    expect(document.body).not.toHaveClass('dark')
  })

  it('leaving Home brings back the side bar and the dark theme', async () => {
    draw('/home')
    fireEvent.click(screen.getByRole('link', { name: 'Go to Province owners' }))
    expect(await screen.findByRole('link', { name: 'Go to Home' })).toBeInTheDocument()
    expect(rail()).toBeInTheDocument()
    expect(document.body).toHaveClass('dark')
    expect(localStorage.getItem(THEME_KEY)).toBe('dark')
  })
})

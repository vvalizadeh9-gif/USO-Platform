import { Link, useLocation } from 'react-router-dom'
import { AppDrawing } from '../../components/AppGlyph'
import { useAuth } from '../../context/AuthContext'
import Symbol from '../kit/Symbol'
import { tabsFor } from '../start'

/** Which tab an address belongs to. */
export function tabOf(pathname) {
  if (/^\/(home|rollout)/.test(pathname)) return 'home'
  if (pathname.startsWith('/explorer')) return 'explorer'
  return /^\/(insights|reports|drive-test\/sites)/.test(pathname) ? 'insights' : null
}

export default function TabBar() {
  const { user, mustChangePassword } = useAuth(), { pathname } = useLocation()
  const on = tabOf(pathname), tabs = mustChangePassword ? [] : tabsFor(user)
  if (tabs.length < 2) return null
  return (
    <nav className="pn-tabs" aria-label="Main">
      {tabs.map(({ id, name, to }) => (
        <Link key={id} to={to} aria-current={id === on ? 'page' : undefined}>
          <span>{id === 'home' ? <Symbol name="home" /> : <AppDrawing id={id} />}</span>{name}
        </Link>
      ))}
    </nav>
  )
}

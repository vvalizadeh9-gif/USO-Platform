import { Link, useLocation } from 'react-router-dom'

/**
 * The page header's inline tabs for a page whose tab lives in the query
 * (`?tab=why`), keeping the rest of the query (the scope) as it is. The
 * header's own link tabs match on the path only, so they cannot tell these
 * apart.
 */
export default function QueryTabs({ tabs, value, param = 'tab', label = 'Views', drop = [] }) {
  const { pathname, search } = useLocation()
  const to = (id) => {
    const next = new URLSearchParams(search)
    next.set(param, id)
    drop.forEach((name) => next.delete(name))
    return `${pathname}?${next}`
  }
  return (
    <nav className="uep-ph-seg" aria-label={label}>
      {tabs.map((tab) => (
        <Link key={tab.id} to={to(tab.id)} replace
          className={`uep-ph-seg-item${tab.id === value ? ' active' : ''}`}
          aria-current={tab.id === value ? 'page' : undefined}>
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}

import { Fragment } from 'react'
import { Link } from 'react-router-dom'
import AppTile from './AppTile'
import RailBrand from './RailBrand'
import RailGlobal from './RailGlobal'
import { HOME_APP, appState, pageCount } from './appRegistry'
import { useRailCollapsed } from './useRailCollapsed'
import { formatNumber } from '../lib/numbers'
import '../styles/chrome.css'

/**
 * The left rail (UEP-47, Design C): all of the app chrome, always shown on
 * desktop. Three blocks, top to bottom:
 *
 * - brand: the UEP mark (Home), the app launcher and the collapse button;
 * - app: Home, then the current app's tile and name and its pages as plain
 *   text rows with their pending counts (UEP-32 late pills). On Home only
 *   Home is listed: the Apps panel lists the apps (UEP-49 §3);
 * - global: notifications, the Light | Dark switch and the account row.
 *
 * Below 1380px, on Home, or when the user collapses it, it is a 56px icon
 * rail (the user's own pick wins): the labels are visually hidden (screen
 * readers still hear them) and each item shows a tooltip.
 */
export default function AppRail({ app, activePage, counts = {}, late = {}, apps = [], user, home = false, onSignOut }) {
  const [collapsed, toggle] = useRailCollapsed(home)
  return (
    <aside className={`uep-rail uep-chrome${collapsed ? ' is-collapsed' : ''}`} aria-label="Side bar">
      <RailBrand apps={apps} collapsed={collapsed} onToggle={toggle} />
      <div className="uep-rail-app">
        <Link to="/home" className={`uep-rail-item${app ? '' : ' is-active'}`} aria-current={app ? undefined : 'page'} data-tip="Home">
          <AppTile app={HOME_APP} size={24} />
          <span className="uep-rail-label uep-rail-row-label">Home</span>
        </Link>
        {app && <AppBlock app={app} activePage={activePage} counts={counts} late={late} />}
      </div>
      <RailGlobal user={user} collapsed={collapsed} onSignOut={onSignOut} />
    </aside>
  )
}

function AppBlock({ app, activePage, counts, late }) {
  return (
    <>
      <div className="uep-rail-head" data-tip={app.name}>
        <AppTile app={app} size={28} />
        <span className="uep-rail-name uep-rail-row-label">{app.name}</span>
      </div>
      {app.pages.length >= 2 && (
        <nav className="uep-rail-items" aria-label={`${app.name} pages`}>
          {app.pages.map((page, i) => (
            <Fragment key={page.id}>
              {page.section && page.section !== page.label && page.section !== app.pages[i - 1]?.section && (
                <span className="uep-rail-section">{page.section}</span>
              )}
              <RailItem app={app} page={page} active={page.id === activePage?.id} counts={counts} late={late} />
            </Fragment>
          ))}
        </nav>
      )}
    </>
  )
}

function RailItem({ app, page, active, counts, late }) {
  const count = page.railCount === false ? 0 : pageCount(page, counts)
  // UEP-32: the count turns into a red pill when the page has late items.
  const lateCount = pageCount(page, late) || 0
  const muted = page.mutedQueues?.some((key) => counts[key] > 0)
  return (
    <Link
      to={page.route}
      state={appState(app)}
      className={`uep-rail-item ${active ? 'is-active' : ''} ${page.divider ? 'has-divider' : ''}`.trim()}
      aria-current={active ? 'page' : undefined}
      data-tip={page.label}
    >
      {/* A plain text row: the collapsed rail shows its initial. */}
      <span className="uep-rail-initial" aria-hidden="true">{page.label.charAt(0)}</span>
      <span className="uep-rail-label uep-rail-row-label">{page.label}</span>
      {count > 0 && (
        <span
          className={`uep-rail-count${muted ? ' is-muted' : lateCount > 0 ? ' is-late' : ''}`}
          title={lateCount > 0 ? `${formatNumber(lateCount)} late` : undefined}
        >
          {formatNumber(count)}
        </span>
      )}
    </Link>
  )
}

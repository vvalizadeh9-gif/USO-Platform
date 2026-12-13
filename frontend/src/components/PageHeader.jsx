import { useEffect } from 'react'
import { Link, NavLink } from 'react-router-dom'
import GlobalSearch from '../shell/GlobalSearch'
import { useRegisterHeader, useShell } from '../shell/shellContext'
import Icon from './Icon'
import FilterMenu from './pageHeader/FilterMenu'
import '../styles/chrome.css'

/**
 * The one page header (UEP-47, Design C): a single 52px row on every page.
 * App chrome (logo, launcher, bell, theme, account) lives in the rail; this
 * row belongs to the page. Slots, left to right, always in this order:
 *
 *   [crumb line / Title] [Tabs] [legacy filters] ··· [Search] [Filters ▾] [Actions…]
 *
 * - `title`: sentence case; the page's <h1>.
 * - `note`: muted text after the breadcrumb ("as of today").
 * - `count`: a node beside the title, e.g. <HeaderCount waiting={224} late={26} />.
 * - `tabs`: [{ id, label, count?, to }] drawn as a segmented control of
 *   links, or any node (a <Tabs> row) when the page drives its own;
 *   `tabsEnd` sits right after them.
 * - `filterSummary`, `filterGroups`, `onResetFilters`: the one filter
 *   button and its popover (components/pageHeader/FilterMenu.jsx).
 * - `filters`: the old inline scope controls. Still drawn, between Tabs and
 *   Search, until the page moves to `filterGroups` (dev warning).
 * - `freshness`: { at, label?, onRefresh?, refreshing? }; the label joins
 *   the crumb line, the refresh button the actions.
 * - `actions`: icon buttons; Export goes last.
 * - `search`: false only on a page with no search.
 *
 * `fallback` is the shell's own plain header for a page that has none yet:
 * its title is not an <h1> (the page keeps its own) and it does not register.
 */
export default function PageHeader({
  title, note, count, tabs, tabsEnd, filters, filterSummary, filterGroups, onResetFilters,
  freshness, actions, headingRef, search = true, fallback = false,
}) {
  // Outside the shell (a page rendered alone in a unit test) there is no
  // router-backed breadcrumb or search to draw.
  const { apps, crumbs, registerHeader } = useShell()
  const inShell = Boolean(registerHeader)
  useRegisterHeader(fallback)
  useLegacyFiltersWarning(filters, title)
  const TitleTag = fallback ? 'div' : 'h1'
  const fresh = freshness?.label
  return (
    <header className="uep-page-header uep-chrome" data-testid={fallback ? 'shell-header' : 'page-header'}>
      <div className="uep-ph-title" data-slot="title">
        {(inShell || note || fresh) && <nav className="uep-ph-crumbs" aria-label="Breadcrumb">
          {/* Home has no crumbs: its note (the date) is the whole line. */}
          {inShell && !(note && !crumbs?.length) && <Crumbs crumbs={crumbs} />}
          {note && <>{inShell && crumbs?.length > 0 && <span className="uep-ph-sep" aria-hidden="true">/</span>}<span>{note}</span></>}
          {fresh && (
            <>
              <span className="uep-ph-sep" aria-hidden="true">·</span>
              <span title={freshness.at ? new Date(freshness.at).toLocaleString() : undefined}>{fresh}</span>
            </>
          )}
        </nav>}
        <div className="uep-ph-title-row">
          <TitleTag className="uep-page-header-title" ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
            {title}
          </TitleTag>
          {count != null && count !== false && <span className="uep-page-header-count">{count}</span>}
        </div>
      </div>
      {(tabs || tabsEnd) && (
        <div className="uep-page-header-tabs" data-slot="tabs">
          {Array.isArray(tabs) ? <LinkTabs tabs={tabs} /> : tabs}
          {tabsEnd && <div className="uep-page-header-tabs-end">{tabsEnd}</div>}
        </div>
      )}
      {filters && <div className="uep-page-header-filters" data-slot="legacy-filters">{filters}</div>}
      <span className="uep-ph-spacer" />
      {search && inShell && <div className="uep-ph-search" data-slot="search"><GlobalSearch apps={apps} compact /></div>}
      {filterGroups?.length > 0 && (
        <div data-slot="filters">
          <FilterMenu summary={filterSummary} groups={filterGroups} onReset={onResetFilters} />
        </div>
      )}
      {(actions || freshness?.onRefresh) && (
        <div className="uep-page-header-end" data-slot="actions">
          {freshness?.onRefresh && <RefreshButton {...freshness} />}
          {actions}
        </div>
      )}
    </header>
  )
}

/** "224 waiting · 26 late": late in danger ink, only when above zero. */
export function HeaderCount({ waiting, late, noun = 'waiting' }) {
  if (waiting == null) return null
  return (
    <>
      <b className="tnum">{waiting.toLocaleString('en-US')}</b> {noun}
      {late > 0 && (
        <>
          {' · '}
          <b className="uep-page-header-late tnum">{late.toLocaleString('en-US')} late</b>
        </>
      )}
    </>
  )
}

function Crumbs({ crumbs }) {
  if (!crumbs?.length) return <Link to="/home">UEP</Link>
  return crumbs.map((c, i) => (
    <span key={`${c.label}-${i}`} className="uep-ph-crumb">
      {i > 0 && <span className="uep-ph-sep" aria-hidden="true">/</span>}
      {c.to ? <Link to={c.to} state={c.state}>{c.label}</Link> : <span aria-current="page">{c.label}</span>}
    </span>
  ))
}

function RefreshButton({ onRefresh, refreshing }) {
  return (
    <button
      type="button"
      className="uep-page-header-btn"
      onClick={onRefresh}
      disabled={refreshing}
      aria-busy={refreshing || undefined}
      aria-label="Refresh"
    >
      <Icon name="renew" size={16} />
    </button>
  )
}

function LinkTabs({ tabs }) {
  return (
    <nav className="uep-ph-seg" aria-label="Views">
      {tabs.map((tab) => (
        <NavLink key={tab.id} to={tab.to} end className="uep-ph-seg-item">
          {tab.label}
          {tab.count > 0 && <span className="ui-tab-count tnum">{tab.count}</span>}
        </NavLink>
      ))}
    </nav>
  )
}

/** Pages still on the old inline `filters` are listed in the dev console,
 * so each can move to the filter popover in its own ticket. */
function useLegacyFiltersWarning(filters, title) {
  const legacy = Boolean(filters)
  const name = typeof title === 'string' ? title : 'a page'
  useEffect(() => {
    if (legacy && import.meta.env.DEV && import.meta.env.MODE !== 'test') {
      console.warn(`[UEP-47] "${name}" passes PageHeader the old \`filters\` node; move it to \`filterGroups\`.`)
    }
  }, [legacy, name])
}

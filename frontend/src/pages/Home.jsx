import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../components/Icon'
import BandWaves from '../components/band/BandWaves'
import { useAuth } from '../context/AuthContext'
import { FEATURE, can, landingFor } from '../lib/access'
import { homeFor } from '../lib/roles'
import AppFooter from '../shell/AppFooter'
import { APPS, locate } from '../shell/appRegistry'
import { useHomeData } from '../shell/HomeData'
import { useShell } from '../shell/shellContext'
import AppsPanel from './home/AppsPanel'
import DrillPanel from './home/DrillPanel'
import HomeLive from './home/HomeLive'
import HomeOverview, { OverviewNote } from './home/HomeOverview'
import HomeTopBar from './home/HomeTopBar'
import RegionSummary from './home/RegionSummary'
import SummaryCard from './home/SummaryCard'
import { TeamNumbers, TeamSites, useTeamHome } from './home/TeamHome'
import WorkCard from './home/WorkCard'
import useHomeNews from './home/useHomeNews'
import useHomeWaves from './home/useHomeWaves'
import { hasUnfinished, summaryCard } from './home/progressModel'
import { WAITING, allTickets, statusLabel } from './home/homeLogic'
import { useRpData } from './insights/shared/hooks'
import { formatNumber } from '../lib/numbers'
import '../styles/home.css'

/**
 * UEP Home (UEP-73, UEP-127): the yellow band of the sign-in page with its moving
 * lines, and on it the top bar and the key numbers; "Your work" as a white card per area; and the Apps list on the
 * right -- from one GET /me/home that the whole shell shares. No side bar and
 * no page header. Light only. Never scaled with the screen.
 * See docs/design/uep-home.md.
 *
 * Two interactions, kept apart on purpose: a number **filters the
 * cards** (`filter`; To do, Esc or the chip clears it), and a row **opens the
 * list behind it** in the side panel (`view`).
 *
 * Two role variants, chosen by the central permission map's `landings`
 * (lib/access.js), built from the same parts:
 *
 * - **region** (Regional manager): no numbers and no work cards -- they own
 *   no tasks -- but their region today, from Roles performance › My area, and
 *   the Insights pages listed as apps.
 * - **work** (the five problem-category owners, UEP-130): their numbers, the ten
 *   sites that wait longest and the way to the Fix queue. No apps.
 */

/** A white card with one centred message: an error, or nothing to do. */
function MessageCard({ icon, title, children, bad = false }) {
  return (
    <div className={`uh-card uh-message${bad ? ' is-bad' : ''}`} role={bad ? 'alert' : undefined}>
      {icon && <Icon name={icon} size={24} />}
      {title && <b>{title}</b>}
      {children}
    </div>
  )
}

function LoadError({ title, onRetry }) {
  return (
    <MessageCard icon="warning--alt" title={title} bad>
      <span>UEP is not responding. Try again.</span>
      <button type="button" className="uh-second-btn" onClick={onRetry}>Retry</button>
    </MessageCard>
  )
}

function CardsSkeleton() {
  return (
    <div className="uh-cards" style={{ '--cards': 3 }} data-testid="cards-skeleton" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="uh-card uh-bones">
          <span className="h-skel" /><span className="h-skel" /><span className="h-skel" /><span className="h-skel" />
        </div>
      ))}
    </div>
  )
}

function FilterChip({ filter, onClear }) {
  return (
    <button type="button" className="uh-chip" onClick={onClear} data-testid="filter-chip">
      {statusLabel(filter)}{filter === WAITING ? '' : ' only'}
      <Icon name="close" size={16} label="Clear the filter" />
    </button>
  )
}

function WorkSection({ children, chip }) {
  return (
    <section className="uh-work" aria-labelledby="home-work">
      <div className="uh-title">
        <h2 id="home-work" className="uh-heading">Your work</h2>
        <span aria-live="polite">{chip}</span>
      </div>
      {children}
    </section>
  )
}

/** Unfiltered, a card shows its unfinished work; a filter shows its queues. */
function WorkCards({ groups, progress, contractor, filter, news, onOpenQueue }) {
  const summaries = filter ? null : progress
  // A card shows when it has a live queue, or unfinished work to count.
  const cards = groups.filter((g) => g.tickets.some((t) => t.count > 0)
    || (g.key !== 'plans' && hasUnfinished(summaries)))
  if (cards.length === 0) {
    return (
      <MessageCard icon="checkmark--outline" title="You're all caught up">
      </MessageCard>
    )
  }
  return (
    <div className="uh-cards" style={{ '--cards': cards.length }}>
      {cards.map((g, i) => {
        const summary = filter ? null : summaryCard(g, summaries, contractor)
        return summary
          ? <SummaryCard key={g.key} group={g} summary={summary} index={i} isNew={news?.groups.includes(g.key)} onOpenQueue={onOpenQueue} />
          : <WorkCard key={g.key} group={g} index={i} filter={filter} onOpenQueue={onOpenQueue} />
      })}
    </div>
  )
}

/** The page around either variant: the top bar,
 * the numbers when there are any, the work, the Apps list and the footer. */
function HomeFrame({ user, scope, exportQueues = null, live, numbers, expand, hasApps = true, busy, footer, children }) {
  const { apps } = useShell()
  const { logout } = useAuth()
  const [paused, togglePaused] = useHomeWaves()
  return (
    <div className="uep-home-page">
      <div className={`uh-band${numbers ? '' : ' is-short'}`}><BandWaves paused={paused} /></div>
      <div className="uh-page" aria-busy={busy}>
        <HomeTopBar user={user} apps={apps} exportQueues={exportQueues} onSignOut={logout} paused={paused} onPause={togglePaused}>
          {live}
          {scope && <p className="uh-scope" data-testid="home-scope">{scope}</p>}
        </HomeTopBar>
        {numbers}
        {children}
        {hasApps && <AppsPanel user={user} expand={expand} />}
        {footer}
      </div>
    </div>
  )
}

/** Home for a Regional manager (landing 'region'). An account not yet linked
 * to provinces never asks for its area, which would only answer 403 (UEP-24
 * F11): it gets a calm empty state instead. */
function RegionHome({ user, footer }) {
  if (user && user.kpi_linked === false) {
    return (
      <HomeFrame user={user} footer={footer} expand={['insights']}>
        <section className="uh-work">
          <div className="uh-title" />
          <MessageCard>
            <p data-testid="region-empty">No provinces are linked to your account yet. Your administrator can add them.</p>
          </MessageCard>
        </section>
      </HomeFrame>
    )
  }
  return <LinkedRegionHome user={user} footer={footer} />
}

function LinkedRegionHome({ user, footer }) {
  const region = useRpData('/kpi/area', {})
  const provinces = region.data?.scope?.provinces
  let body
  if (region.data) body = <RegionSummary data={region.data} />
  else {
    body = (
      <section className="uh-work">
        <div className="uh-title" />
        {region.error ? <LoadError title={region.error} onRetry={region.retry} /> : <CardsSkeleton />}
      </section>
    )
  }
  return (
    <HomeFrame user={user} scope={provinces == null ? null : `Your provinces: ${formatNumber(provinces)}`}
      busy={!region.data && !region.error} footer={footer} expand={['insights']}>
      {body}
    </HomeFrame>
  )
}

/** Home for a fix team (landing 'work'): a summary, and nothing to answer. */
function TeamHome({ user, home, live, footer }) {
  const { readAt } = useHomeData()
  const team = useTeamHome(readAt)
  let body = <section className="uh-work is-full"><CardsSkeleton /></section>
  if (team.data) body = <TeamSites sites={team.data.sites} total={team.data.totals.basket} home={home} />
  else if (team.error) body = <section className="uh-work is-full"><LoadError title="Your sites didn't load" onRetry={team.reload} /></section>
  return (
    <HomeFrame user={user} footer={footer} live={live} hasApps={false} busy={!team.data && !team.error}
      numbers={team.data ? <TeamNumbers totals={team.data.totals} /> : <OverviewNote>{team.error ? "Your numbers didn't load" : 'Getting your numbers'}</OverviewNote>}>
      {body}
    </HomeFrame>
  )
}

/** The app a ticket's page belongs to, for the panel's crumb. */
function appNameOf(ticket) {
  const [path, search = ''] = ticket.url.split('?')
  return locate(APPS, path, search ? `?${search}` : '').app?.name
}

/** The filter and the side panel, and what opens them. */
function useHomeInteractions() {
  const [filter, setFilter] = useState(null)
  const [view, setView] = useState(null)
  const panelOpen = Boolean(view)

  const toggleFilter = useCallback((key) => setFilter((f) => (f === key ? null : key)), [])
  const clearFilter = useCallback(() => setFilter(null), [])
  const closePanel = useCallback(() => setView(null), [])
  const openQueue = (ticket) => {
    const appName = appNameOf(ticket)
    setView({ kind: 'list', ticket, crumb: appName || 'UEP', appName, status: filter && filter !== WAITING ? filter : 'all' })
  }

  // Esc clears the filter -- unless the panel is open: its own Esc closes it first.
  useEffect(() => {
    if (!filter || panelOpen) return undefined
    const onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) setFilter(null) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [filter, panelOpen])

  return { filter, toggleFilter, clearFilter, view, openQueue, closePanel }
}

/** The numbers and the work, for each state of GET /me/home. */
function homeParts({ user, data, error, reload, news, ui }) {
  if (error === 'forbidden') {
    return {
      numbers: null,
      work: (
        <WorkSection>
          <MessageCard>
            <p>Home isn't available for your role. <Link to={homeFor(user)}>Go to your start page</Link></p>
          </MessageCard>
        </WorkSection>
      ),
    }
  }
  if (!data && error) {
    return {
      numbers: <OverviewNote>Your numbers didn't load</OverviewNote>,
      work: <WorkSection><LoadError title="Your work didn't load" onRetry={reload} /></WorkSection>,
    }
  }
  if (!data) {
    return {
      numbers: <OverviewNote testId="overview-skeleton">Getting your numbers</OverviewNote>,
      work: <WorkSection><CardsSkeleton /></WorkSection>,
    }
  }
  return {
    numbers: <HomeOverview totals={data.totals} filter={ui.filter} onFilter={ui.toggleFilter} />,
    work: (
      <WorkSection chip={ui.filter && <FilterChip filter={ui.filter} onClear={ui.clearFilter} />}>
        <WorkCards groups={data.groups} progress={data.progress} contractor={user?.role?.name === 'Contractor'}
          filter={ui.filter} news={news} onOpenQueue={ui.openQueue} />
      </WorkSection>
    ),
  }
}

export default function Home() {
  const { user } = useAuth()
  const { data, error, readAt, reload } = useHomeData()
  const news = useHomeNews(data)
  const landing = landingFor(user)
  const ui = useHomeInteractions()
  const footer = <AppFooter data={data} failed={Boolean(error) && !data} />
  if (landing === 'region') return <RegionHome user={user} footer={footer} />

  const live = data && readAt && <HomeLive readAt={readAt} news={news} />
  if (landing === 'work') return <TeamHome user={user} home={data} live={live} footer={footer} />

  const canExport = can(user, FEATURE.EXPORTS)
  const mine = allTickets(data).filter((t) => t.holder === 'self' && t.count > 0)
  const { numbers, work } = homeParts({ user, data, error, reload, news, ui })
  return (
    <>
      <HomeFrame user={user} footer={footer} busy={!data && !error} numbers={numbers}
        live={live}
        exportQueues={data && canExport ? mine.map((t) => t.queue_key) : null}>
        {work}
      </HomeFrame>
      <DrillPanel view={ui.view} canExport={canExport} onClose={ui.closePanel} home />
    </>
  )
}

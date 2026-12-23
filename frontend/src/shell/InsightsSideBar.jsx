import { Fragment } from 'react'
import { Link } from 'react-router-dom'
import AppGlyph from '../components/AppGlyph'
import Icon from '../components/Icon'
import UepMark from '../components/UepMark'
import CountUp from '../components/work-kit/CountUp'
import { useGlidingPill } from '../components/work-kit/useGlidingPill'
import { appState, pageCount } from './appRegistry'
import '../styles/insights-kit.css'

/** The caption of a group of pages, over its first page. */
const captionOf = (page, before) => (page.section && page.section !== before?.section ? page.section : null)

function PageLink({ app, page, active, counts }) {
  const count = pageCount(page, counts)
  // Work that waits for somebody else is a quiet number (UEP-32).
  const others = page.mutedQueues?.some((key) => counts[key] > 0)
  return (
    <Link to={page.route} state={appState(app)} className="ik-nav" aria-current={active ? 'page' : undefined}>
      <Icon name={page.icon} size={20} />
      <span>{page.label}</span>
      {count > 0 && <small className={others ? 'is-others' : undefined}><CountUp value={count} /></small>}
    </Link>
  )
}

/**
 * The side bar of a page on the UEP design system (UEP-75): the mark, Home,
 * and the app's pages under their group captions, each with its open work
 * (UEP-82, the numbers of Home). Always open. Search, notifications and the
 * account are in the page's top bar. Pages not redesigned yet keep AppRail.
 * `home`: what the person's first page is called; `onHome`: it is open.
 */
export default function InsightsSideBar({ app, activePage, counts = {}, home = 'Home', onHome = false }) {
  const { ref, pillRef } = useGlidingPill(`${app?.id} ${activePage?.id} ${onHome}`)
  return (
    <aside className="ik-side" aria-label="Side bar">
      <Link to="/home" className="ik-brand" aria-label="UEP Home">
        <UepMark size={32} brand />
        <span>UEP</span>
      </Link>
      <nav aria-label="Main" ref={ref}>
        <i ref={pillRef} className="ik-nav-pill" aria-hidden="true" />
        <Link to="/home" className="ik-nav" aria-current={onHome ? 'page' : undefined}><Icon name="home" size={20} /><span>{home}</span></Link>
        {app && (
          <>
            <h2><AppGlyph app={app} solid />{app.name}</h2>
            {app.pages.map((page, i) => {
              const caption = captionOf(page, app.pages[i - 1])
              return (
                <Fragment key={page.id}>
                  {caption && <h3>{caption}</h3>}
                  <PageLink app={app} page={page} active={page.id === activePage?.id} counts={counts} />
                </Fragment>
              )
            })}
          </>
        )}
      </nav>
    </aside>
  )
}

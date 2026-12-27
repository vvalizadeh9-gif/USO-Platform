import { Fragment } from 'react'
import { Link } from 'react-router-dom'
import AppGlyph from '../components/AppGlyph'
import Icon from '../components/Icon'
import UepMark from '../components/UepMark'
import CountUp from '../components/work-kit/CountUp'
import { useGlidingPill } from '../components/work-kit/useGlidingPill'
import { appState, pageCount } from './appRegistry'
import { groupsOf, isTold } from './pageGroups'
import '../styles/insights-kit.css'
import '../styles/insights-side.css'

/** With this many pages the cards share the whole height of the panel. */
const FULL = 7

/** The caption of a group of pages, over its first page. */
const captionOf = (page, before) => (page.section && page.section !== before?.section ? page.section : null)

function PageCount({ page, counts }) {
  const count = pageCount(page, counts)
  // Work that waits for somebody else is a quiet number (UEP-32).
  const others = page.mutedQueues?.some((key) => counts[key] > 0)
  return count > 0 && <small className={others ? 'is-others' : undefined}><CountUp value={count} /></small>
}

function PlainPages({ app, activePage, counts }) {
  return (
    <>
      <h2><AppGlyph app={app} solid />{app.name}</h2>
      {app.pages.map((page, i) => {
        const caption = captionOf(page, app.pages[i - 1])
        return (
          <Fragment key={page.id}>
            {caption && <h3>{caption}</h3>}
            <Link to={page.route} state={appState(app)} className="ik-nav" aria-current={page.id === activePage?.id ? 'page' : undefined}>
              <Icon name={page.icon} size={16} />
              <span>{page.label}</span>
              <PageCount page={page} counts={counts} />
            </Link>
          </Fragment>
        )
      })}
    </>
  )
}

/** A page with its icon on a tile and one line of what it shows. */
function ToldLink({ to, state, icon, name, line, isCurrent, children }) {
  return (
    <Link to={to} state={state} className="ik-nav" title={line} aria-current={isCurrent ? 'page' : undefined}>
      <i className="ik-nav-tile" aria-hidden="true"><Icon name={icon} size={16} /></i>
      <span className="ik-nav-words"><b>{name}</b> <span>{line}</span></span>
      {children}
    </Link>
  )
}

/** The pages under the question they answer, one card for each question. */
function ToldPages({ app, activePage, counts }) {
  return groupsOf(app.pages).map((group) => (
    <section key={group.name} className="ik-group" style={{ '--n': group.pages.length }}>
      <h3>{group.name}</h3>
      {group.pages.map((page) => (
        <ToldLink key={page.id} to={page.route} state={appState(app)} icon={page.icon} name={page.label} line={page.line} isCurrent={page.id === activePage?.id}>
          <PageCount page={page} counts={counts} />
        </ToldLink>
      ))}
    </section>
  ))
}

/**
 * The side bar of a page on the UEP design system (UEP-75): the mark, Home,
 * and the app's pages under their group captions, each with its open work
 * (UEP-82, the numbers of Home). Always open. Search, notifications and the
 * account are in the page's top bar. Pages not redesigned yet keep AppRail.
 * Pages under questions (pageGroups.js, for who starts on Rollout today) stand
 * on MTN yellow and say what they show (UEP-101).
 * `home`: what the person's first page is called; `onHome`: it is open;
 * `foot`: at the end of the bar.
 */
export default function InsightsSideBar({ app, activePage, counts = {}, home = 'Home', onHome = false, foot }) {
  const told = isTold(app)
  const { ref, pillRef } = useGlidingPill(`${app?.id} ${activePage?.id} ${onHome}`)
  const look = told ? ` is-told${app.pages.length >= FULL ? ' is-full' : ''}` : ''
  return (
    <aside className={`ik-side${look}`} aria-label="Side bar">
      <Link to="/home" className="ik-brand" aria-label="UEP Home">
        <UepMark size={26} brand />
        <span>UEP</span>
      </Link>
      <nav aria-label="Main" ref={ref}>
        <i ref={pillRef} className="ik-nav-pill" aria-hidden="true" />
        {told
          ? <ToldLink to="/home" icon="home" name={home} line={home === 'Home' ? 'Your work' : 'Key numbers'} isCurrent={onHome} />
          : <Link to="/home" className="ik-nav" aria-current={onHome ? 'page' : undefined}><Icon name="home" size={16} /><span>{home}</span></Link>}
        {app && (told
          ? <ToldPages app={app} activePage={activePage} counts={counts} />
          : <PlainPages app={app} activePage={activePage} counts={counts} />)}
      </nav>
      {foot}
    </aside>
  )
}

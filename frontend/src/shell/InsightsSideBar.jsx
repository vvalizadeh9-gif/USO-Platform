import { Link } from 'react-router-dom'
import AppGlyph from '../components/AppGlyph'
import Icon from '../components/Icon'
import UepMark from '../components/UepMark'
import Glyph from '../components/insights-kit/Glyph'
import { GLYPHS } from '../components/insights-kit/glyphs'
import { appState } from './appRegistry'
import '../styles/insights-kit.css'

/** An Insights page's own line icon; one added to the registry later falls
 * back to its Carbon icon until it is drawn. */
function PageIcon({ page }) {
  const name = PAGE_GLYPH[page.id]
  return name in GLYPHS ? <Glyph name={name} size={24} /> : <Icon name={page.icon} size={24} />
}
const PAGE_GLYPH = {
  dashboards: 'drive-test', 'acceptance-dashboard': 'acceptance', status: 'status', map: 'map',
  activity: 'activity', ranking: 'ranking', gaps: 'gaps',
}

/**
 * The side bar of an Insights page on the UEP design system (UEP-75): the
 * mark, Home, and the app's pages, always open. Search, notifications and the
 * account are in the page's top bar. Pages not redesigned yet keep AppRail.
 */
export default function InsightsSideBar({ app, activePage }) {
  return (
    <aside className="ik-side" aria-label="Side bar">
      <Link to="/home" className="ik-brand" aria-label="UEP Home">
        <UepMark size={36} brand />
        <span>UEP</span>
      </Link>
      <nav aria-label="Main">
        <Link to="/home" className="ik-nav"><Glyph name="home" size={24} /><span>Home</span></Link>
        {app && (
          <>
            <h2><AppGlyph app={app} solid />{app.name}</h2>
            {app.pages.map((page) => (
              <Link key={page.id} to={page.route} state={appState(app)} className="ik-nav"
                aria-current={page.id === activePage?.id ? 'page' : undefined}>
                <PageIcon page={page} />
                <span>{page.label}</span>
              </Link>
            ))}
          </>
        )}
      </nav>
    </aside>
  )
}

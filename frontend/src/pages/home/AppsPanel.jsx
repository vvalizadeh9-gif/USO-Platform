import { Link } from 'react-router-dom'
import AppGlyph from '../../components/AppGlyph'
import { appRoute, appState, appsFor } from '../../shell/appRegistry'
import { formatNumber } from '../../lib/numbers'

/** What each app is for, short enough for one line of the list. */
const ABOUT = {
  explorer: 'Sites, villages and records',
  'drive-test': 'Health checks and tests',
  acceptance: 'ICT and CRA per village',
  'monthly-plan': 'Internal and contractor PIP',
  insights: 'Dashboards and gaps',
  data: 'Imports and reconciliation',
  admin: 'Users and settings',
}

/** From this many entries the rows take their smaller height. */
const MANY = 7

/**
 * The list's entries. Normally one per app. An app named in `expand` is listed
 * page by page instead -- the region landing shows the Insights pages as apps
 * of their own, because they are a Regional manager's whole Insights. Each
 * page keeps its app's tile.
 */
// eslint-disable-next-line react-refresh/only-export-components -- tested on its own
export function panelEntries(apps, expand = []) {
  return apps.flatMap((app) => {
    if (!expand.includes(app.id)) return [{ key: app.id, app, name: app.name, about: ABOUT[app.id], to: appRoute(app) }]
    return app.pages.map((page) => ({
      key: `${app.id}:${page.id}`, app, name: page.label, about: page.description || ABOUT[app.id], to: page.route,
    }))
  })
}

/** Every app this user may open, in one list (UEP-73). `late` is the viewer's
 * own late items by app id, summed from Home's cards (homeLogic lateByApp), so
 * the label always says what the card says. */
export default function AppsPanel({ user, late = {}, expand }) {
  const entries = panelEntries(appsFor(user), expand)
  return (
    <aside className="uh-apps" aria-labelledby="home-apps">
      <h2 id="home-apps" className="uh-heading">Apps</h2>
      <ul className={`uh-card uh-app-list${entries.length >= MANY ? ' is-many' : ''}`}>
        {entries.map((entry) => (
          <li key={entry.key}>
            <Link to={entry.to} state={appState(entry.app)} className="uh-app" data-app={entry.key}>
              <AppGlyph app={entry.app} />
              <span className="uh-app-text">
                <span className="uh-app-line">
                  <b className="uh-app-name">{entry.name}</b>
                  {late[entry.key] > 0 && <em className="uh-late">{formatNumber(late[entry.key])} late</em>}
                </span>
                <small>{entry.about}</small>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </aside>
  )
}

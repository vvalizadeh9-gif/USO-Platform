import { Link } from 'react-router-dom'
import AppGlyph from '../../components/AppGlyph'
import { appRoute, appState, appsFor, groupApps } from '../../shell/appRegistry'

/**
 * The list's entries. Normally one per app. An app named in `expand` is listed
 * page by page instead -- the region landing shows the Insights pages as apps
 * of their own, because they are a Regional manager's whole Insights. Each
 * page keeps its app's tile.
 */
// eslint-disable-next-line react-refresh/only-export-components -- tested on its own
export function panelEntries(apps, expand = []) {
  return apps.flatMap((app) => {
    if (!expand.includes(app.id)) return [{ key: app.id, app, name: app.name, to: appRoute(app) }]
    return app.pages.map((page) => ({
      key: `${app.id}:${page.id}`, app, name: page.label, to: page.route,
    }))
  })
}

/** Every app this user may open, under what it is for: Rollout, Reports, Setup. */
export default function AppsPanel({ user, expand }) {
  const groups = groupApps(panelEntries(appsFor(user), expand), (entry) => entry.app.group)
  return (
    <aside className="uh-apps" aria-labelledby="home-apps">
      <h2 id="home-apps" className="uh-heading">Apps</h2>
      <div className="uh-card uh-app-groups">
        {groups.map((group) => (
          <section key={group.id} className="uh-app-group" aria-labelledby={`home-apps-${group.id}`} style={{ '--n': group.items.length }}>
            <h3 id={`home-apps-${group.id}`} className={groups.length === 1 ? 'sr-only' : undefined}>{group.label}</h3>
            <ul>
              {group.items.map((entry) => (
                <li key={entry.key}>
                  <Link to={entry.to} state={appState(entry.app)} className="uh-app" data-app={entry.key}>
                    <AppGlyph app={entry.app} />
                    <span className="uh-app-text">
                      <b className="uh-app-name">{entry.name}</b>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </aside>
  )
}

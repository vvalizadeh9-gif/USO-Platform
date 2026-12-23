import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import DetailsDrawer from '../../components/insights-kit/DetailsDrawer'
import SitePath from '../../components/work-kit/SitePath'
import SiteStory from '../../components/work-kit/SiteStory'
import { stepNow } from '../../components/work-kit/siteStory'
import { useAuth } from '../../context/AuthContext'
import { FEATURE, can } from '../../lib/access'
import { provinceName } from '../../lib/provinceNames'
import { typeLabel } from '../explorer/listModel'
import { HistoryState } from './SiteHistory'
import { SitePanelContext } from './sitePanelContext'
import { useSiteHistory } from './useSiteHistory'
import { plural } from './words'
import { Fa } from './cells'

function Summary({ site }) {
  const facts = [typeLabel(site.site_type), site.technologies.join(' ')].filter(Boolean).join(', ')
  return <>{provinceName(site.province)}{site.province && facts ? ', ' : ''}{facts}</>
}

function VillageList({ villages }) {
  return (
    <section className="dta-panel-villages">
      <h3>{plural(villages.length, 'village')}</h3>
      <ul>{villages.map((v) => <li key={v.id}><b><Fa>{v.name}</Fa></b><small>{v.code}</small></li>)}</ul>
    </section>
  )
}

/** A site's history at the right, over any page (UEP-83). */
function SitePanel({ target, onClose }) {
  const { user } = useAuth()
  const { site, events, error, reload } = useSiteHistory(target.work_item_id)
  const explorer = can(user, FEATURE.EXPLORER) && (
    <Link to={`/explorer/sites/${target.work_item_id}`} className="ik-second-button">Open in Explorer</Link>
  )
  return (
    <DetailsDrawer bySide path={[{ key: String(target.work_item_id), name: target.site_code || `Site ${target.work_item_id}` }]} onStep={onClose}
      summary={site && <Summary site={site} />} onClose={onClose} footer={explorer}>
      <div className="dta-panel">
        {site ? (
          <>
            <SitePath step={site.step} />
            <SiteStory siteKey={target.work_item_id} events={events} now={stepNow(site)} />
            {site.villages.length > 0 && <VillageList villages={site.villages} />}
          </>
        ) : <HistoryState error={error} onRetry={reload} />}
      </div>
    </DetailsDrawer>
  )
}

/** Every site code and "Round n" under it opens the site's panel. */
export function SitePanelProvider({ children }) {
  const [target, setTarget] = useState(null)
  const close = useCallback(() => setTarget(null), [])
  return (
    <SitePanelContext.Provider value={setTarget}>
      {children}
      {target && <SitePanel target={target} onClose={close} />}
    </SitePanelContext.Provider>
  )
}

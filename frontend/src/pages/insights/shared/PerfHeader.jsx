// The Design C page header (UEP-47) for the Insights pages that came out of
// Roles performance (UEP-48): Daybook and Ranking. Insights is a flat list
// now, so there are no tabs between them; the title is the page's own name
// and the breadcrumb says whose figures these are.
import PageHeader from '../../../components/PageHeader'
import Icon from '../../../components/Icon'
import { useAuth } from '../../../context/AuthContext'
import { canCompare } from '../../../lib/roles'
import { insightsNote } from './model'

const PAGE_TITLES = { daybook: 'Daybook', ranking: 'Ranking' }

export default function PerfHeader({
  tab,
  title,
  subtitle,
  onExport,
  exportLabel = 'Export',
  exporting = false,
  controls = null,
  tabs = null,
}) {
  const { user } = useAuth()
  const comparer = canCompare(user)
  const picker = typeof title === 'string' ? null : title
  return (
    <>
      <PageHeader
        title={PAGE_TITLES[tab] || (typeof title === 'string' ? title : '')}
        note={insightsNote(user)}
        tabs={tabs}
        filters={(picker || subtitle) && (
          <>
            {picker}
            {subtitle && <span className="rp-header-note">{subtitle}</span>}
          </>
        )}
        actions={(controls || onExport) && (
          <>
            {controls}
            {onExport && (
              <button type="button" className="rp-button" onClick={onExport} disabled={exporting}>
                <Icon name="download" size={16} />
                {exporting ? 'Building…' : exportLabel}
              </button>
            )}
          </>
        )}
      />
      {comparer && <p className="uep-small-screen-note">Best viewed on a larger screen</p>}
    </>
  )
}

import Icon from '../../../components/Icon'
import PageHeader from '../../../components/PageHeader'
import { scopeFilters } from '../../drivetest/dashboard/scopeFilters'
import StreamTabs from './StreamTabs'

/** The Acceptance dashboard's page header (UEP-47): title and as-of note,
 * the stream tabs inline, search, the one filter button and Export. */
export default function Toolbar({ data, isContractor, tab, onTab, scope, setScope, unit, setUnit, years, onExport, exporting }) {
  const pastYear = scope.year !== 'all' && data && !data.as_of_today
  // A contractor always sees only its own villages: no contractor filter.
  const filters = scopeFilters({
    data, scope, setScope, unit, setUnit, years,
    units: ['villages', 'sites'],
    currentYear: data ? String(data.today.year) : '',
    showContractor: !isContractor,
  })
  return (
    <PageHeader
      title="Acceptance"
      note={pastYear ? `Totals as of the end of ${scope.year}` : 'Totals as of today'}
      tabs={<StreamTabs value={tab} onChange={onTab} />}
      {...filters}
      actions={
        <button type="button" className="uep-page-header-btn" aria-label="Export" onClick={onExport} disabled={exporting}>
          <Icon name="download" size={16} />
        </button>
      }
    />
  )
}

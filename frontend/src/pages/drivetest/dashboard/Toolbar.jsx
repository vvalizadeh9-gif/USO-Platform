import Icon from '../../../components/Icon'
import PageHeader from '../../../components/PageHeader'
import { scopeFilters } from './scopeFilters'

/** The Drive Test dashboard's page header (UEP-47): title and as-of note,
 * search, the one filter button and Export. */
export default function Toolbar({ data, scope, setScope, unit, setUnit, years, onExport, exporting }) {
  const pastYear = scope.year !== 'all' && data && !data.as_of_today
  const lockedContractor = (data?.contractors ?? []).length === 1 && data?.contractor_id != null
  const filters = scopeFilters({
    data, scope, setScope, unit, setUnit, years,
    units: ['sites', 'villages'],
    currentYear: data ? String(data.today.year) : '',
    showContractor: !lockedContractor,
  })
  return (
    <PageHeader
      title="Drive test"
      note={pastYear ? `Totals as of the end of ${scope.year}` : 'Totals as of today'}
      {...filters}
      actions={
        <button type="button" className="uep-page-header-btn" aria-label="Export" onClick={onExport} disabled={exporting}>
          <Icon name="download" size={16} />
        </button>
      }
    />
  )
}

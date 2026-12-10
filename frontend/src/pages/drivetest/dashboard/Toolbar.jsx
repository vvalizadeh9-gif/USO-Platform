import Icon from '../../../components/Icon'
import PageHeader from '../../../components/PageHeader'
import { scopeFilters } from './scopeFilters'

/** The Drive Test dashboard's page header (UEP-47): title and as-of note,
 * the other views as tabs, search, the one filter button and Export. */
export default function Toolbar({ data, scope, setScope, unit, setUnit, years, onExport, exporting, onView, views }) {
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
      tabs={views.length > 0 && <ViewTabs views={views} onView={onView} />}
      {...filters}
      actions={
        <button type="button" className="uep-page-header-btn" aria-label="Export" onClick={onExport} disabled={exporting}>
          <Icon name="download" size={16} />
        </button>
      }
    />
  )
}

/** Overview (this page) and the Breakdowns / Contractors views. */
function ViewTabs({ views, onView }) {
  return (
    <div className="uep-ph-seg" role="group" aria-label="Views">
      <button type="button" className="uep-ph-seg-item" aria-pressed="true">Overview</button>
      {views.map((v) => (
        <button key={v.key} type="button" className="uep-ph-seg-item" aria-pressed="false" onClick={() => onView(v.key)}>
          {v.label}
        </button>
      ))}
    </div>
  )
}

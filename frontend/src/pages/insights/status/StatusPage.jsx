import { useCallback, useState } from 'react'
import InsightsPage from '../../../components/insights-kit/InsightsPage'
import { InsightsFailed } from '../../../components/insights-kit/PageStates'
import WordSwitch from '../../../components/insights-kit/WordSwitch'
import { useFileExport } from '../../../components/insights-kit/useFileExport'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE, can } from '../../../lib/access'
import { canCompare } from '../../../lib/roles'
import { useFetch } from '../../drivetest/dashboard/hooks'
import DetailsPanel from './DetailsPanel'
import Filters from './Filters'
import HoldersView from './HoldersView'
import NationalView from './NationalView'
import StatusBones from './StatusBones'
import Totals from './Totals'
import WhyView from './WhyView'
import { groupOf, groupOptions, scopeText, viewsFor } from './model'
import { useStatusView } from './useStatusView'
import '../../../styles/status.css'

/**
 * Insights › Status (UEP-48, redesigned in UEP-76): where every village
 * stands now, why the rest is not done, who holds it, and how each area
 * compares with the country. Figures from `GET /kpi/status`, `/holders` and
 * `/national`; one selection for the details, the village list and the Excel
 * file from `/kpi/status/panel`.
 */
export default function StatusPage() {
  const { user } = useAuth()
  const own = user?.role?.name === 'Contractor'
  const page = useStatusView(own)
  const { view, scope } = page
  const scopeParams = scope ? { scope: scopeText(scope) } : {}
  const { data, error, reload } = useFetch('/kpi/status', scopeParams)
  const [drill, setDrill] = useState(null)
  const close = useCallback(() => setDrill(null), [])
  const { busy, save } = useFileExport()
  const mayExport = can(user, FEATURE.EXPORTS)
  const exportScope = () => save('/kpi/status.xlsx', scopeParams, 'status-villages.xlsx')
  const exportSelection = (params) => save('/kpi/status/panel/villages.xlsx', params, 'status-villages.xlsx')

  return (
    <InsightsPage
      title="Status"
      className="is-calm"
      switcher={<WordSwitch label="View" options={viewsFor(own)} value={view} onChange={page.setView} />}
      filters={<Filters own={own} ownName={data?.scope.label} scope={scope} setScope={page.setScope} />}
      onExport={mayExport ? exportScope : undefined}
      exporting={busy}
    >
      {error && <InsightsFailed error={error} what="Status" onRetry={reload} />}
      {!error && !data && <StatusBones />}
      {!error && data && (
        <>
          <Totals chain={data.chain} own={own} slim={view !== 'why'} onOpen={setDrill} />
          <View data={data} page={page} own={own} scopeParams={scopeParams} comparer={canCompare(user)} onOpen={setDrill} />
        </>
      )}
      {drill && (
        <DetailsPanel drill={drill} setDrill={setDrill} scopeParams={scopeParams} onClose={close}
          onExport={mayExport ? exportSelection : undefined} exporting={busy} />
      )}
    </InsightsPage>
  )
}

/** Each approval column with the villages that miss only this approval. */
function withOnly({ chain, columns }) {
  const n = (key) => chain.find((step) => step.key === key)?.villages ?? 0
  const both = n('both_approved')
  return { ...columns, ict: { ...columns.ict, only: n('cra_approved') - both }, cra: { ...columns.cra, only: n('ict_approved') - both } }
}

/** The chosen view under the totals. */
function View({ data, page, own, scopeParams, comparer, onOpen }) {
  const { view, scope } = page
  if (view === 'why') return <WhyView key={scopeParams.scope} columns={withOnly(data)} own={own} onOpen={onOpen} />
  const options = groupOptions(data.groupings, scope)
  const shared = { scopeParams, own, by: groupOf(page.by, options, scope), groupOptions: options, onBy: page.setBy }
  if (view === 'holders') return <HoldersView {...shared} scope={scope} onOpen={onOpen} />
  // A coordinator or regional manager may look at one contractor in their
  // area, nothing else; a contractor at nobody.
  const canOpen = (by) => comparer || (!own && by === 'contractor')
  return <NationalView {...shared} measure={page.measure} onMeasure={page.setMeasure} canOpen={canOpen} onOpenMember={page.openMember} />
}

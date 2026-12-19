// Status (UEP-48): where everything stands right now, and why the rest isn't
// done. Three tabs under one chain of five cards:
//   Why not done      three boxes by reason, with how long they have waited
//   Who holds it      the remaining work by province / region / contractor /
//                     coordinator / regional manager
//   Against national  the old Area ranking
// Every click opens one side panel (HoldersPanel). The URL carries the tab and
// the scope (?tab=holders&scope=province:تهران), so a view can be shared.
import { useCallback, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import PageHeader from '../../../components/PageHeader'
import DownloadIcon from '../../../components/DownloadIcon'
import QueryTabs from '../../../components/insights/QueryTabs'
import { useDownload, useInsights } from '../../../components/insights/useInsights'
import { useAuth } from '../../../context/AuthContext'
import { useToast } from '../../../context/ToastContext'
import { FEATURE, can } from '../../../lib/access'
import { canCompare } from '../../../lib/roles'
import { useFillPage } from '../../../components/pageMode'
import { RpCard } from '../shared/parts'
import { insightsNote } from '../shared/model'
import ChainCards from './ChainCards'
import HoldersPanel from './HoldersPanel'
import HoldersTab from './HoldersTab'
import NationalTab from './NationalTab'
import WhyTab from './WhyTab'
import { TABS, nationalQuery, parseScope, scopeText, tabOf } from './model'
import { useGroupBy } from './useGroupBy'
import { useScopeFilter } from './useScopeFilter'
import '../../../styles/insights.css'
import '../../../styles/untitled-ui.css'

export default function StatusPage() {
  const { user } = useAuth()
  const toast = useToast()
  useFillPage()
  const [params, setParams] = useSearchParams()
  const [panel, setPanel] = useState(null)
  const [groupBy] = useGroupBy()
  const own = user?.role?.name === 'Contractor'
  const comparer = canCompare(user)
  const tab = tabOf(params.get('tab'))
  const scope = parseScope(params.get('scope'))
  const scopeParam = scopeText(scope)
  const canExport = can(user, FEATURE.EXPORTS)

  const setScope = useCallback((next) => {
    const p = new URLSearchParams(params)
    if (next) p.set('scope', scopeText(next))
    else p.delete('scope')
    setParams(p, { replace: true })
    setPanel(null)
  }, [params, setParams])
  const pick = (next) => {
    const p = new URLSearchParams(params)
    p.set('scope', scopeText(next))
    p.set('tab', 'why')
    setParams(p)
  }

  const scoped = scopeParam ? { scope: scopeParam } : {}
  const { data, error, loading, retry } = useInsights('/kpi/status', scoped)
  const filter = useScopeFilter({ scope, onScope: setScope, comparer, own })
  const onExportError = useCallback((message) => toast.error('Export failed', message), [toast])
  const exportFor = {
    why: ['/kpi/status.xlsx', scoped, 'UEP-status.xlsx'],
    holders: ['/kpi/status/holders.xlsx', { ...scoped, group_by: groupBy }, 'UEP-who-holds-it.xlsx'],
    national: ['/kpi/area.xlsx', nationalQuery(scope, params.get('breakdown')), 'UEP-against-national.xlsx'],
  }[tab]
  const exporter = useDownload(...exportFor, onExportError)

  return (
    <div className="ins ins-status">
      <PageHeader
        title="Status"
        note={insightsNote(user)}
        tabs={<QueryTabs tabs={TABS} value={tab} drop={['breakdown', 'measure']} />}
        filterSummary={filter.summary}
        filterGroups={filter.groups}
        onResetFilters={filter.reset}
        actions={canExport && (
          <button type="button" className="uep-page-header-btn" aria-label="Export to Excel" title="Export to Excel"
            onClick={exporter.run} disabled={exporter.busy} aria-busy={exporter.busy || undefined}>
            <DownloadIcon />
          </button>
        )}
      />
      <main className="ins-main">
        {data ? (
          <>
            <ChainCards chain={data.chain} own={data.own} onOpen={setPanel} />
            {tab === 'why' && <WhyTab columns={data.columns} onOpen={setPanel} />}
            {tab === 'holders' && <HoldersTab scopeParam={scopeParam} onOpen={setPanel} />}
            {tab === 'national' && <NationalTab scope={scope} own={own} onPick={pick} />}
          </>
        ) : (
          <RpCard label="Status" loading={loading} error={error} onRetry={retry} />
        )}
      </main>
      {panel && (
        <HoldersPanel filters={panel} scopeParam={scopeParam} canExport={canExport}
          onChange={setPanel} onClose={() => setPanel(null)} />
      )}
    </div>
  )
}

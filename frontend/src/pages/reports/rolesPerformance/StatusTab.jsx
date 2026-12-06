// Status: where everything stands right now, and why the rest isn't done, for
// drive test, ICT and CRA (UEP-43a).
//
// A snapshot. The progress bar on top; "Why not done yet" below, as three
// boxes, each by reason or by owner. A progress cell opens the villages behind
// it; a box row's name opens the side panel of who holds those villages (the
// Lifecycle gaps drawer); every count above zero exports exactly its rows.
//
// The URL carries everything: the tab in the path, the scope and the mode in
// the query (?scope=rm:Name&mode=owner), so back and forward work and a
// filtered view can be shared.
import { useCallback, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../context/AuthContext'
import { useToast } from '../../../context/ToastContext'
import { FEATURE, can } from '../../../lib/access'
import GapDrawer from '../../../components/GapDrawer'
import DrillPanel from '../../home/DrillPanel'
import PerfHeader from './PerfHeader'
import PipelineChain from './PipelineChain'
import ReasonTable from './ReasonTable'
import ScopePicker from './ScopePicker'
import ExportCount from './ExportCount'
import { useExport, useRpData } from './hooks'
import { parseScopeValue, scopeValue } from './model'
import { RpCard } from './parts'
import {
  COLUMNS,
  MODES,
  asOfText,
  drillParams,
  holderRows,
  modeOf,
  statusScope,
} from './statusModel'
import { formatNumber } from '../../../lib/numbers'
import { LENSES, holdersParts, lensNoun } from '../lifecycleGaps'
import '../../../styles/home.css'
import './status.css'

export default function StatusTab({ search }) {
  const { user } = useAuth()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [views, setViews] = useState([])
  const [holders, setHolders] = useState(null)
  const [lens, setLens] = useState(LENSES[0].key)
  const own = user?.role?.name === 'Contractor'
  const mode = modeOf(params.get('mode'))
  const scope = parseScopeValue(params.get('scope') || 'country')
  const scopeParam = statusScope(scope)
  const query = scopeParam ? { scope: scopeParam } : {}

  const { data, error, loading, retry } = useRpData('/kpi/status', query)
  const onExportError = useCallback((message) => toast.error('Export failed', message), [toast])
  const exporter = useExport('/kpi/status.xlsx', query, 'UEP-roles-status.xlsx', onExportError)

  const change = (name, value) => {
    const next = new URLSearchParams(params)
    if (value) next.set(name, value)
    else next.delete(name)
    setParams(next)
  }
  const setScope = (next) => change('scope', next ? scopeValue(next) : null)

  const open = (title, crumb, target) =>
    setViews([{ kind: 'status', title, crumb, params: drillParams(target, scopeParam) }])
  const openTile = (tile) =>
    open(tile.authority ? `${tile.authority} ${tile.label}` : tile.label, 'Progress', { column: tile.key })
  const canExport = can(user, FEATURE.EXPORTS)
  const openRow = (meta) => (target, title) => setHolders({ meta, target, title })

  return (
    <>
      <PerfHeader
        tab="status"
        title={own ? null : <ScopePicker scope={scope.lens === 'country' ? null : scope} onChange={setScope} />}
        showPicker
        chip={data?.scope?.chip}
        subtitle={asOfText(data?.as_of)}
        search={search}
        onExport={exporter.run}
        exportLabel="Export to Excel"
        exporting={exporter.busy}
      />
      <div className="rp-body st-body">
        {data ? (
          <>
            <PipelineChain chain={data.chain} onOpen={openTile} />
            <div className="st-why">
              <h2 className="st-why-title">Why not done yet</h2>
              <ModeSwitch mode={mode} onChange={(key) => change('mode', key === 'reason' ? null : key)} />
            </div>
            <div className="st-cols">
              {COLUMNS.map((meta) => (
                <ReasonTable key={meta.key} column={data.columns[meta.key]} meta={meta} mode={mode}
                  own={data.own} scope={scopeParam} canExport={canExport} onOpen={openRow(meta)} />
              ))}
            </div>
          </>
        ) : (
          <RpCard label="Status" loading={loading} error={error} onRetry={retry} />
        )}
      </div>
      <DrillPanel
        views={views}
        canExport={canExport}
        onPush={(view) => setViews((v) => [...v, view])}
        onBack={() => setViews((v) => v.slice(0, -1))}
        onClose={() => setViews([])}
      />
      {holders && (
        <Holders
          key={`${holders.meta.key}|${JSON.stringify(holders.target)}`}
          {...holders}
          own={own}
          scope={scopeParam}
          lens={lens}
          onLens={setLens}
          canExport={canExport}
          onClose={() => setHolders(null)}
        />
      )}
    </>
  )
}

/**
 * The side panel for one row or box total: who holds those villages, under
 * the chosen lens. The server groups them (`group_by`), each group adding up
 * to the villages; a group's Pending exports exactly its villages.
 */
function Holders({ meta, target, title, own, scope, lens, onLens, canExport, onClose }) {
  const shownLens = own ? 'contractor' : lens
  const params = drillParams({ ...target, group_by: shownLens }, scope)
  const { data, loading } = useRpData('/kpi/status/drill', { ...params, unit: 'villages' })
  const total = data?.villages ?? 0
  const rows = data?.groups ? holderRows(data.groups, total) : []
  const base = drillParams(target, scope)
  const item = title
  const ready = Boolean(data)
  const holding = rows.filter((r) => r.count > 0).length
  const parts = holdersParts(rows, shownLens, total)

  return (
    <GapDrawer
      open
      onClose={onClose}
      authority={meta.authority}
      title={title}
      hero={{
        figure: ready
          ? <ExportCount value={total} box={meta.short} item={item} params={base} enabled={canExport} />
          : '—',
        note: ready ? `${formatNumber(data.sites)} ${data.sites === 1 ? 'site' : 'sites'}` : null,
      }}
      lens={shownLens}
      lensOptions={own ? null : LENSES}
      onLens={onLens}
      rows={rows}
      renderCount={(row) => (
        <ExportCount value={row.count} box={meta.short} item={`${item} · ${row.name}`}
          params={{ ...base, group_by: shownLens, group_key: row.name }} enabled={canExport} />
      )}
      loading={loading}
      summary={holding > 0 && (
        <>
          <strong>{parts.holders}</strong> {parts.noun} {parts.verb} these{' '}
          <strong>{parts.total}</strong> {parts.villages} · most pending first
        </>
      )}
      empty={ready && total === 0
        ? { title: 'Nothing is waiting here.', hint: `No villages are in this row, so no ${lensNoun(shownLens, 2)} hold any.` }
        : null}
    />
  )
}

function ModeSwitch({ mode, onChange }) {
  return (
    <div className="st-switch" role="group" aria-label="Group pending by">
      {MODES.map((m) => (
        <button key={m.key} type="button" aria-pressed={mode === m.key} onClick={() => onChange(m.key)}>
          {m.label}
        </button>
      ))}
    </div>
  )
}

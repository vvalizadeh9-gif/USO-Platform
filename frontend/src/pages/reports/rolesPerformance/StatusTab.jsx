// Status: where everything stands right now, and why the rest isn't done, for
// drive test, ICT and CRA (UEP-43a).
//
// A snapshot. The progress chain on top; "Why not done yet" below, as three
// columns, each by reason or by owner. Every number opens the villages behind
// it in the right-side panel, with an Excel file of exactly those rows.
//
// The URL carries everything: the tab in the path, the scope and the mode in
// the query (?scope=rm:Name&mode=owner), so back and forward work and a
// filtered view can be shared.
import { useCallback, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../context/AuthContext'
import { useToast } from '../../../context/ToastContext'
import { FEATURE, can } from '../../../lib/access'
import DrillPanel from '../../home/DrillPanel'
import PerfHeader from './PerfHeader'
import PipelineChain from './PipelineChain'
import PushTag from './PushTag'
import ReasonTable from './ReasonTable'
import ScopePicker from './ScopePicker'
import { useExport, useRpData } from './hooks'
import { parseScopeValue, scopeValue } from './model'
import { RpCard } from './parts'
import {
  COLUMNS,
  MODES,
  asOfText,
  columnTitle,
  drillParams,
  modeOf,
  statusScope,
} from './statusModel'
import '../../../styles/home.css'
import './status.css'

export default function StatusTab({ search }) {
  const { user } = useAuth()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [views, setViews] = useState([])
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
  const openRow = (meta) => (target) => open(drillTitle(target, meta, own), columnTitle(meta, own), { column: meta.key, ...target })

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
        exporting={exporter.busy}
      />
      <div className="rp-body st-body">
        {data ? (
          <>
            <PipelineChain chain={data.chain} onOpen={openTile} />
            <div className="st-why">
              <h2 className="st-why-title">Why not done yet</h2>
              <ModeSwitch mode={mode} onChange={(key) => change('mode', key === 'reason' ? null : key)} />
              <Legend />
            </div>
            <div className="st-cols">
              {COLUMNS.map((meta) => (
                <ReasonTable key={meta.key} column={data.columns[meta.key]} meta={meta} mode={mode}
                  own={data.own} onOpen={openRow(meta)} />
              ))}
            </div>
          </>
        ) : (
          <RpCard label="Status" loading={loading} error={error} onRetry={retry} />
        )}
      </div>
      <DrillPanel
        views={views}
        canExport={can(user, FEATURE.EXPORTS)}
        onPush={(view) => setViews((v) => [...v, view])}
        onBack={() => setViews((v) => v.slice(0, -1))}
        onClose={() => setViews([])}
      />
    </>
  )
}

/** A row opens "<reason>" or, by owner, "<owner>": the panel's title. */
function drillTitle(target, meta, own) {
  if (target.reason) return target.reason
  return own && target.owner === 'Contractor' ? 'You' : target.owner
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

function Legend() {
  return (
    <p className="st-legend">
      <span><i className="st-fill-progress" aria-hidden="true" />in progress</span>
      <span><i className="st-fill-waiting" aria-hidden="true" />waiting</span>
      <span><i className="st-fill-bad" aria-hidden="true" />problematic / rejected</span>
      <span><PushTag />most villages × longest wait</span>
    </p>
  )
}

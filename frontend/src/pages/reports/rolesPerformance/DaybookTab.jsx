// Daybook: who did what, by day, week, month, year or custom range (UEP-43b).
//
// Four tiles (DT done, Filed, ICT approved, CRA approved) with "vs usual";
// "Who is moving" by contractor, coordinator, province or CRA region; and an
// Activity list. Every number opens the villages or sites behind it in the
// right-side panel, with an Excel file of exactly those rows.
//
// The URL carries everything (period, range, lens, filters, type), so back
// and forward work and a view can be shared. All counting is the server's.
import { useCallback, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../context/AuthContext'
import { useToast } from '../../../context/ToastContext'
import { FEATURE, can } from '../../../lib/access'
import DrillPanel from '../../home/DrillPanel'
import ActivityFeed from './ActivityFeed'
import FilterChips from './FilterChips'
import PerfHeader from './PerfHeader'
import PeriodControls from './PeriodControls'
import PeriodGauge from './PeriodGauge'
import { useDaybookFeed } from './useDaybookFeed'
import { useExport, useRpData } from './hooks'
import {
  COLUMNS, LENSES, TILE_TYPES, addFilter, barScale, columnMax, columnTitle, drillTarget, drillView,
  filterParams, fmtN, hiddenToggle, lastAction, lensLabel, quietAria, rangeError, readState,
  removeFilter, tileName, tileSub, writeState,
} from './daybookModel'
import { RpCard } from './parts'
import '../../../styles/home.css'
import './daybook.css'

const TILE_DRILL = {
  dt: { metric: 'dt' },
  filed: { metric: 'filed' },
  ict: { metric: 'approved', authority: 'ICT' },
  cra: { metric: 'approved', authority: 'CRA' },
}
const TILE_EDGE = { dt: 'dt', filed: 'filed', ict: 'approved', cra: 'approved' }

export default function DaybookTab({ search }) {
  const { user } = useAuth()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [views, setViews] = useState([])
  const [showIdle, setShowIdle] = useState(false)
  const own = user?.role?.name === 'Contractor'
  const state = readState(params, own)
  const error = rangeError(state)

  // An impossible range asks nothing: the last good one stays on screen.
  const good = useRef(state)
  if (!error) good.current = state
  const asked = good.current

  const common = filterParams(asked)
  const summary = useRpData('/kpi/daybook/summary', { ...common, lens: asked.lens })
  const data = summary.data
  const period = data?.period
  const live = asked.period === 'day' && Boolean(period) && period.next == null && !data?.gauge?.weekend
  const feed = useDaybookFeed({ ...common, ...(asked.type ? { type: asked.type } : {}) }, live)

  const exportParams = { ...common, lens: asked.lens, ...(asked.type ? { type: asked.type } : {}) }
  const onExportError = useCallback((message) => toast.error('Export failed', message), [toast])
  const exporter = useExport('/kpi/daybook/export.xlsx', exportParams, 'UEP-daybook.xlsx', onExportError)

  const go = (next) => setParams(writeState(next, own))
  const setPeriod = (key) => {
    if (key === 'custom') go({ ...state, period: key, from: period?.from ?? null, to: period?.to ?? null, type: state.type })
    else go({ ...state, period: key, from: null, to: null })
  }
  const step = (day) => go({ ...state, from: day, to: null })
  const setRange = (patch) => go({ ...state, ...patch })
  const toggleFilter = (lens, name) =>
    go(state.filters[lens] === name ? removeFilter(state, lens) : addFilter(state, lens, name))
  const setType = (type) => go({ ...state, type: state.type === type ? null : type })

  const open = (title, crumb, target) => {
    const drillParams = drillTarget(asked, target)
    setViews([drillView(title, crumb, drillParams, target.metric)])
  }
  const showPending = () => {
    feed.show()
    summary.retry()
  }

  const lenses = LENSES.filter((l) => !(own && l.key === 'contractor'))

  return (
    <>
      <PerfHeader
        tab="daybook"
        search={search}
        onExport={exporter.run}
        exporting={exporter.busy}
        controls={<PeriodControls state={state} period={period} error={error} onPeriod={setPeriod} onStep={step} onRange={setRange} />}
      />
      <div className="rp-body dbk-body">
        <div className="dbk-main">
          {data ? (
            <>
              <div className="dbk-bar">
                <PeriodGauge gauge={data.gauge} />
                <FilterChips filters={asked.filters} empty={own ? 'Your company' : 'All provinces · everyone'}
                  onRemove={(lens) => go(removeFilter(state, lens))} onClear={() => go({ ...state, filters: {} })} />
              </div>
              {!period.recorded ? (
                <p className="dbk-unrecorded">
                  UEP did not record activity this early (it starts in Mehr 1405). Pick a later period.
                </p>
              ) : (
                <>
                  <Tiles tiles={data.tiles} lens={asked.lens} type={asked.type} onType={setType} onOpen={open} />
                  <WhoIsMoving data={data} lens={asked.lens} lenses={lenses} filters={asked.filters}
                    showIdle={showIdle} onToggleIdle={() => setShowIdle((v) => !v)}
                    onLens={(lens) => { setShowIdle(false); go({ ...state, lens }) }}
                    onFilter={toggleFilter} onOpen={open} />
                </>
              )}
            </>
          ) : (
            <RpCard label="Daybook" loading={summary.loading} error={summary.error} onRetry={summary.retry} />
          )}
        </div>
        <ActivityFeed feed={{ ...feed, show: showPending }} period={asked.period} live={live}
          type={asked.type} onClearType={() => setType(asked.type)} />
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

// ----- Tiles ------------------------------------------------------------------------

function Delta({ delta }) {
  return <span className="dbk-delta" data-worse={delta.worse ? '' : undefined}>{delta.text}</span>
}

function Tiles({ tiles, lens, type, onType, onOpen }) {
  return (
    <div className="dbk-tiles">
      {tiles.map((tile) => {
        const name = tileName(tile, lens)
        const on = type === TILE_TYPES[tile.key]
        const drill = TILE_DRILL[tile.key]
        return (
          <div key={tile.key} className="dbk-tile" data-on={on ? '' : undefined}>
            <button type="button" className="dbk-tile-head" aria-pressed={on} onClick={() => onType(tile.key)}>
              <i data-edge={TILE_EDGE[tile.key]} aria-hidden="true" />
              {name}
              <Delta delta={tile.delta} />
            </button>
            <button type="button" className="dbk-num dbk-tile-figure" disabled={!tile.value}
              aria-label={`${name}: ${tile.value} ${tile.unit}. Show them`}
              onClick={() => onOpen(name, 'Daybook', drill)}>
              <b>{fmtN(tile.value) === '–' ? '0' : fmtN(tile.value)}</b><span>{tile.unit}</span>
            </button>
            <TileSub tile={tile} onOpen={onOpen} />
          </div>
        )
      })}
    </div>
  )
}

/** The line under the figure: its numbers open their own villages too. */
function TileSub({ tile, onOpen }) {
  if (tile.key === 'dt') return <span className="dbk-tile-sub">{tileSub(tile)}</span>
  if (tile.key === 'filed') {
    return (
      <span className="dbk-tile-sub">
        {[['ICT', tile.ict], ['CRA', tile.cra]].map(([authority, n], i) => (
          <span key={authority}>
            {i > 0 && ' · '}
            <button type="button" className="dbk-num" disabled={!n}
              aria-label={`${authority} filed: ${n}. Show them`}
              onClick={() => onOpen(`${authority} filed`, 'Daybook', { metric: 'filed', authority })}>
              {authority} {n}
            </button>
          </span>
        ))}
      </span>
    )
  }
  const authority = tile.key.toUpperCase()
  return (
    <span className="dbk-tile-sub" data-bad={tile.rejected ? '' : undefined}>
      <button type="button" className="dbk-num" disabled={!tile.rejected}
        aria-label={`${authority} rejected: ${tile.rejected}. Show them`}
        onClick={() => onOpen(`${authority} rejected`, 'Daybook', { metric: 'rejected', authority })}>
        {tile.rejected} rejected
      </button>
    </span>
  )
}

// ----- Who is moving -----------------------------------------------------------------

function WhoIsMoving({ data, lens, lenses, filters, showIdle, onToggleIdle, onLens, onFilter, onOpen }) {
  const { rows, quiet, idle } = data
  const byProvince = lens === 'province'
  const shownQuiet = byProvince ? [] : quiet
  const toggle = hiddenToggle(lens, quiet, idle, showIdle)
  const maxima = Object.fromEntries(COLUMNS.map((c) => [c.key, columnMax(rows, c.key)]))
  const quietRow = (q) => ({ name: q.name, waiting: q.waiting, last_days: q.last_days })
  return (
    <section className="dbk-card" aria-labelledby="dbk-moving">
      <div className="dbk-card-head">
        <h2 id="dbk-moving">Who is moving</h2>
        <div className="dbk-lenses" role="group" aria-label="Group by">
          {lenses.map((l) => (
            <button key={l.key} type="button" aria-pressed={lens === l.key} onClick={() => onLens(l.key)}>{l.label}</button>
          ))}
        </div>
      </div>
      {data.imports.length > 0 && (
        <p className="dbk-imports">{data.imports.map((i) => i.text).join(' · ')}: statuses changed, not counted as activity</p>
      )}
      <div className="dbk-grid dbk-grid-head">
        <span>{lensLabel(lens)}</span>
        {COLUMNS.map((c) => (
          <span key={c.key} className="dbk-colhead"><i data-edge={c.edge} aria-hidden="true" />{columnTitle(c, lens)}</span>
        ))}
        <span className="dbk-r">vs usual</span>
      </div>
      <div className="dbk-rows">
        {rows.map((row) => (
          <div key={row.name} className="dbk-grid dbk-row" data-sel={filters[lens] === row.name ? '' : undefined}>
            <NameButton lens={lens} name={row.name} selected={filters[lens] === row.name} onFilter={onFilter} />
            {COLUMNS.map((c) => (
              <Cell key={c.key} column={c} value={row[c.key]} max={maxima[c.key]}
                label={`${row.name}, ${columnTitle(c, lens)}`}
                onOpen={() => onOpen(row.name, columnTitle(c, lens), {
                  metric: c.metric, lens, name: row.name,
                })} />
            ))}
            <Delta delta={row.delta} />
          </div>
        ))}
        {shownQuiet.map((q) => (
          <QuietRow key={q.name} row={quietRow(q)} lens={lens} selected={filters[lens] === q.name} onFilter={onFilter} />
        ))}
        {showIdle && byProvince && quiet.map((q) => (
          <QuietRow key={q.name} row={quietRow(q)} lens={lens} selected={filters[lens] === q.name} onFilter={onFilter} />
        ))}
        {showIdle && idle.map((name) => (
          <QuietRow key={name} row={{ name, waiting: 'nothing waiting', last_days: null }} lens={lens}
            selected={filters[lens] === name} onFilter={onFilter} />
        ))}
        {!rows.length && !quiet.length && !idle.length && <p className="dbk-empty">No activity for this filter.</p>}
        {toggle && <button type="button" className="dbk-link dbk-toggle" onClick={onToggleIdle}>{toggle}</button>}
      </div>
    </section>
  )
}

function NameButton({ lens, name, selected, onFilter }) {
  return (
    <button type="button" className="dbk-name" aria-pressed={selected}
      aria-label={`${selected ? 'Remove filter' : 'Filter by'} ${lensLabel(lens)} ${name}`}
      onClick={() => onFilter(lens, name)}>
      {name}
    </button>
  )
}

function Cell({ column, value, max, label, onOpen }) {
  return (
    <span className="dbk-cell">
      {value ? (
        <button type="button" className="dbk-num dbk-n" aria-label={`${label}: ${value}. Show them`} onClick={onOpen}>
          {fmtN(value)}
        </button>
      ) : <span className="dbk-n dbk-zero" aria-label={`${label}: none`}>–</span>}
      <span className="dbk-meter" aria-hidden="true">
        <i data-edge={column.edge} style={{ transform: `scaleX(${barScale(value, max)})` }} />
      </span>
    </span>
  )
}

function QuietRow({ row, lens, selected, onFilter }) {
  return (
    <div className="dbk-grid dbk-row dbk-quiet" data-sel={selected ? '' : undefined}>
      <button type="button" className="dbk-name" aria-pressed={selected}
        aria-label={selected ? `Remove filter ${lensLabel(lens)} ${row.name}` : quietAria(row)}
        onClick={() => onFilter(lens, row.name)}>
        {row.name}
      </button>
      <span className="dbk-quiet-text">
        No activity · {row.waiting} · last action <b>{lastAction(row.last_days)}</b>
      </span>
    </div>
  )
}

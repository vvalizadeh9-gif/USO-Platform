import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import api from '../../api/client'
import Icon from '../../components/Icon'
import { useDialogFocus } from '../../components/useDialogFocus'
import { useLeave } from '../../components/useLeave'
import { useAuth } from '../../context/AuthContext'
import { describeBlobError, filenameFrom, saveBlob } from '../../lib/download'
import { formatNumber } from '../../lib/numbers'
import useDebounced from '../../lib/useDebounced'
import { provinceName } from '../../lib/provinceNames'
import { NO_GROUP, STATUSES, ageBar, openUrl, unitFor } from './homeLogic'

/**
 * The panel behind every number on Home (UEP-27 §4.5).
 *
 * The page owns the open `view` (null when closed) and passes `onClose`:
 *
 * * `{ kind: 'list', ticket, crumb, appName, status }` -- a queue's items:
 *   status chips, search, grouping, age bars, Export and Open in {app};
 * * `{ kind: 'status', ... }` -- the villages or sites behind one number on
 *   the Insights pages.
 *
 * `home` draws it in Home's own look (UEP-73).
 *
 * A dialog over a light scrim: the page behind never scrolls or reflows, and
 * the list scrolls inside. Esc, ✕ and the scrim close it, and focus returns
 * to the number that opened it (useDialogFocus).
 */
export default function DrillPanel({ view, ...rest }) {
  return view ? <OpenPanel view={view} {...rest} /> : null
}

function OpenPanel({ view, canExport, onClose, home = false }) {
  const panelRef = useRef(null)
  const titleId = useId()
  const { leaving, close } = useLeave(onClose)
  useDialogFocus(true, panelRef, close)
  const View = VIEWS[view.kind]
  return createPortal(
    <div className={`hd-root${home ? ' is-home' : ''}${leaving ? ' is-leaving' : ''}`}>
      <div className="hd-scrim" onClick={close} data-testid="drill-scrim" />
      <aside ref={panelRef} className="hd-panel" role="dialog" aria-modal="true" aria-labelledby={titleId} data-view={view.kind}>
        <View view={view} titleId={titleId} canExport={canExport} onClose={close} />
      </aside>
    </div>,
    document.body,
  )
}

// ---------------------------------------------------------------------------
// Shared parts
// ---------------------------------------------------------------------------
function Header({ titleId, crumb, title, figure, onClose, children }) {
  return (
    <div className="hd-head">
      <div className="hd-top">
        <div className="hd-titles">
          <div className="hd-crumb">{crumb}</div>
          <h2 id={titleId}>{title}{figure && <small>{figure}</small>}</h2>
        </div>
        <button type="button" className="hd-close" aria-label="Close" onClick={onClose}>
          <Icon name="close" size={16} />
        </button>
      </div>
      {children}
    </div>
  )
}

/** Downloads a server-built file; reports what went wrong when it fails.
 * Home's top bar Export uses it too. */
// eslint-disable-next-line react-refresh/only-export-components -- shared with Home's top bar
export function useExport() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const run = async (url, params, fallback) => {
    setBusy(true)
    setError(null)
    try {
      const r = await api.get(url, { params, responseType: 'blob' })
      saveBlob(r.data, filenameFrom(r.headers, fallback))
    } catch (err) {
      setError(await describeBlobError(err, 'Could not export the list.'))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}

function ExportButton({ exporter, onClick }) {
  return (
    // aria-disabled, not disabled: a disabled button drops focus to <body>,
    // and Esc would then no longer reach the panel.
    <button
      type="button"
      className={`hd-export${exporter.busy ? ' is-busy' : ''}`}
      onClick={exporter.busy ? undefined : onClick}
      aria-disabled={exporter.busy || undefined}
      aria-busy={exporter.busy}
    >
      <Icon name="download" size={16} />
      {exporter.busy ? 'Preparing…' : 'Export to Excel'}
    </button>
  )
}

function Footer({ count, exporter, onExport, children }) {
  return (
    <div className="hd-foot">
      <span className="hd-count">{count}</span>
      {exporter.error && <span className="hd-error" role="alert">{exporter.error}</span>}
      {onExport && <ExportButton exporter={exporter} onClick={onExport} />}
      {children}
    </div>
  )
}

function useFetch(url, params) {
  const [state, setState] = useState({ data: null, error: null, loading: true })
  const key = JSON.stringify(params || {})
  useEffect(() => {
    let live = true
    setState((s) => ({ ...s, loading: true }))
    api.get(url, params ? { params } : undefined)
      .then((r) => live && setState({ data: r.data, error: null, loading: false }))
      .catch(() => live && setState((s) => ({ ...s, error: 'This list didn’t load.', loading: false })))
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is the params
  }, [url, key])
  return state
}

function Empty({ title, hint }) {
  return <div className="hd-empty"><b>{title}</b>{hint && <span>{hint}</span>}</div>
}

const totalOf = (counts) => Object.values(counts || {}).reduce((a, b) => a + b, 0)

// ---------------------------------------------------------------------------
// List: one queue's items
// ---------------------------------------------------------------------------
const GROUPS = [['none', 'No groups'], ['province', 'Province'], ['contractor', 'Contractor']]
const SEARCH_DEBOUNCE_MS = 250
const PAGE = 1000

function AgeBar({ item, own }) {
  const bar = ageBar(item)
  const cls = { late: 'hs-late', due_soon: 'hs-due', on_time: 'hs-on-time', no_date: 'hs-no-date' }[item.status]
  let text
  if (item.status === 'no_date') text = <span>No date</span>
  else if (own && item.age_days != null && item.sla_days != null) {
    text = <span><b>{formatNumber(item.age_days)}</b> of {formatNumber(item.sla_days)} {unitFor(item.sla_days, 'days')}</span>
  } else if (item.age_days != null) {
    text = <><b>{formatNumber(item.age_days)} {unitFor(item.age_days, 'days')}</b>{item.sla_days != null && <span>SLA {item.sla_days}</span>}</>
  } else if (item.due_at) {
    text = <span>Due {new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(item.due_at))}</span>
  }
  return (
    <span className={`hd-age ${cls}`}>
      <span className="hd-age-text">{text}</span>
      <span className="hd-track" aria-hidden="true">
        <i style={{ width: `${bar.width}%` }} />
        {bar.tick != null && <u style={{ left: `${bar.tick}%` }} />}
      </span>
    </span>
  )
}

/** A contractor's meta line: never its own company, and a health check's
 * village count. The province is Persian data, so it is set apart. */
function OwnMeta({ item }) {
  const holder = item.holder_name === item.contractor ? null : item.holder_name
  const parts = [
    item.village_name && item.site_id,
    item.province && <span key="p" className="hd-province">{provinceName(item.province)}</span>,
    holder,
    item.villages != null && `${formatNumber(item.villages)} ${unitFor(item.villages, 'villages')}`,
  ].filter(Boolean)
  if (!parts.length) return '—'
  return parts.map((part, i) => <Fragment key={i}>{i > 0 && ' · '}{part}</Fragment>)
}

function ItemRow({ item, index, own }) {
  const meta = [item.village_name && item.site_id, provinceName(item.province), item.holder_name].filter(Boolean).join(' · ')
  return (
    <div className="hd-item" style={{ '--r': index }} data-status={item.status}>
      <b>{item.label}{item.village_name && item.village_name !== item.label ? ` ${item.village_name}` : ''}</b>
      <AgeBar item={item} own={own} />
      <span className="hd-meta">{own ? <OwnMeta item={item} /> : meta || '—'}</span>
    </div>
  )
}

function ItemList({ data, own }) {
  if (data.items.length === 0) return <Empty title="No matches" hint="Try another word or filter." />
  if (data.group === 'none') return data.items.map((item, i) => <ItemRow key={item.id} item={item} index={i} own={own} />)
  // The server orders items by group, largest first: a header where one starts.
  const groupOf = (item) => item[data.group] || NO_GROUP[data.group]
  const byKey = Object.fromEntries(data.groups.map((g) => [g.key, g]))
  const out = []
  let current = null
  data.items.forEach((item, i) => {
    const key = groupOf(item)
    if (key !== current) {
      current = key
      const g = byKey[key] || { key, count: 0, late: 0 }
      out.push(
        <div key={`g:${key}`} className="hd-group" style={{ '--r': i }} role="heading" aria-level={3}>
          {key}<span>{formatNumber(g.count)}{g.late ? ` · ${formatNumber(g.late)} late` : ''}</span>
        </div>,
      )
    }
    out.push(<ItemRow key={item.id} item={item} index={i} own={own} />)
  })
  return out
}

function ListView({ view, titleId, canExport, onClose }) {
  const navigate = useNavigate()
  // A contractor's list has no grouping and never names the contractor (UEP-38).
  const { user } = useAuth()
  const own = user?.role?.name === 'Contractor'
  const ticket = view.ticket
  const [status, setStatus] = useState(view.status || 'all')
  const [q, setQ] = useState('')
  const [group, setGroup] = useState('none')
  const debouncedQ = useDebounced(q, SEARCH_DEBOUNCE_MS)
  const params = useMemo(() => ({ status, q: debouncedQ, group, size: PAGE }), [status, debouncedQ, group])
  const { data, error, loading } = useFetch(`/me/queues/${ticket.queue_key}/items`, params)
  const exporter = useExport()
  const counts = data?.counts_by_status
  const all = totalOf(counts)
  // A queue whose SLA is shorter than a week is due soon with a day left.
  const shortSla = data?.due_soon_days === 1
  const statusChips = shortSla
    ? [['due_soon', 'Due soon (1 day or less left)', counts?.due_soon || 0], ['late', 'Late', counts?.late || 0]]
    : STATUSES.filter((s) => counts?.[s.key]).map((s) => [s.key, s.label, counts[s.key]])
  const chips = [['all', 'All', all], ...statusChips]
  const exportParams = { status, q: debouncedQ, group }
  return (
    <>
      <Header
        titleId={titleId}
        crumb={view.crumb}
        title={ticket.short_label}
        figure={`${formatNumber(ticket.count)} ${unitFor(ticket.count, ticket.unit)}`}
        onClose={onClose}
      >
        <div className="hd-sum">
          <div className="hd-bar is-thick" aria-hidden="true">
            {STATUSES.filter((s) => counts?.[s.key]).map((s) => <i key={s.key} className={s.cls} style={{ flexGrow: counts[s.key] }} />)}
          </div>
          <div className="hd-chips" role="group" aria-label="Filter by status">
            {chips.map(([key, label, n]) => (
              <button key={key} type="button" className="hd-chip" aria-pressed={status === key} data-status={key} onClick={() => setStatus(key)}>
                {key !== 'all' && <i className={STATUSES.find((s) => s.key === key).cls} aria-hidden="true" />}
                {label} <b>{formatNumber(n)}</b>
              </button>
            ))}
          </div>
        </div>
      </Header>
      <div className="hd-tools">
        <label className="hd-search">
          <Icon name="search" size={16} />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={own ? 'Find a site or village' : 'Find a site, village or contractor'} aria-label="Find in this list" maxLength={100} />
        </label>
        {!own && (
          <div className="hd-seg" role="group" aria-label="Group by">
            {GROUPS.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={group === key} onClick={() => setGroup(key)}>{label}</button>
            ))}
          </div>
        )}
      </div>
      <div className="hd-list" tabIndex={0} aria-label="Items" aria-busy={loading} data-testid="drill-list">
        {error && !data && <Empty title={error} hint="Close the panel and try again." />}
        {!data && !error && <ListSkeleton />}
        {data && <ItemList data={data} own={own} />}
        {data && data.total > data.items.length && (
          <p className="hd-more">Showing the first {formatNumber(data.items.length)}. Export to Excel for all {formatNumber(data.total)}.</p>
        )}
      </div>
      <Footer
        count={data ? `${formatNumber(data.total)} in this list` : ' '}
        exporter={exporter}
        onExport={canExport ? () => exporter.run(`/me/queues/${ticket.queue_key}/export.xlsx`, exportParams, 'UEP_List.xlsx') : null}
      >
        <button
          type="button"
          className="hd-open"
          onClick={() => { onClose(); navigate(openUrl(ticket.url, { status, q: debouncedQ })) }}
        >
          Open in {view.appName || 'UEP'}<Icon name="arrow--right" size={16} />
        </button>
      </Footer>
    </>
  )
}

function ListSkeleton() {
  return (
    <div aria-hidden="true" className="hd-skel">
      {[0, 1, 2, 3, 4].map((i) => <span key={i} className="h-skel" style={{ height: 36, marginBottom: 8 }} />)}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Status (Roles Performance): the villages or sites behind one number
// ---------------------------------------------------------------------------
const STATUS_UNITS = [['villages', 'Villages'], ['sites', 'Sites']]

function StatusItem({ item, unit, own }) {
  const where = [
    item.province && <span key="p" className="hd-province">{provinceName(item.province)}</span>,
    !own && item.contractor,
    unit === 'sites' && `${formatNumber(item.villages)} ${unitFor(item.villages, 'villages')}`,
    item.days != null && `${formatNumber(item.days)} ${unitFor(item.days, 'days')}`,
  ].filter(Boolean)
  return (
    <div className="hd-item hd-srow">
      <b>
        <span className="hd-code">{item.site_id}</span>
        {unit === 'villages' && (
          <>
            <span className="hd-code">{item.village_id}</span>
            <span className="hd-fa" dir="auto">{item.village_name}</span>
          </>
        )}
      </b>
      <span className="hd-state">{item.state}</span>
      <span className="hd-meta">
        {where.length ? where.map((part, i) => <Fragment key={i}>{i > 0 && ' · '}{part}</Fragment>) : '—'}
        {item.detail && <span className="hd-detail">{item.detail}</span>}
      </span>
    </div>
  )
}

function StatusView({ view, titleId, canExport, onClose }) {
  const { user } = useAuth()
  const own = user?.role?.name === 'Contractor'
  // Status offers both counts; Daybook (view.endpoint) fixes one: its panel
  // counts what the number clicked counted.
  const fixed = view.unit
  const [picked, setUnit] = useState('villages')
  const unit = fixed ?? picked
  const params = useMemo(() => (fixed ? view.params : { ...view.params, unit }), [view.params, unit, fixed])
  const { data, error } = useFetch(view.endpoint ?? '/kpi/status/drill', params)
  const exporter = useExport()
  const items = data?.items ?? []
  return (
    <>
      <Header
        titleId={titleId}
        crumb={view.crumb}
        title={view.title}
        figure={data ? `${formatNumber(data.villages)} villages · ${formatNumber(data.sites)} sites` : null}
        onClose={onClose}
      >
        {!fixed && (
          <div className="hd-sum">
            <div className="hd-seg" role="group" aria-label="Count by">
              {STATUS_UNITS.map(([key, label]) => (
                <button key={key} type="button" aria-pressed={unit === key} onClick={() => setUnit(key)}>{label}</button>
              ))}
            </div>
          </div>
        )}
      </Header>
      <div className="hd-list" tabIndex={0} aria-label="Items" aria-busy={!data && !error} data-testid="drill-list">
        {error && !data && <Empty title={error} hint="Close the panel and try again." />}
        {!data && !error && <ListSkeleton />}
        {data && items.length === 0 && <Empty title="Nothing here" />}
        {items.map((item, i) => (
          <StatusItem key={`${item.site_id}:${item.village_id ?? i}`} item={item} unit={unit} own={own} />
        ))}
        {data && data.total > items.length && (
          <p className="hd-more">Showing the first {formatNumber(items.length)}. Export to Excel for all {formatNumber(data.total)}.</p>
        )}
      </div>
      <Footer
        count={data ? `${formatNumber(data.total)} ${unit}` : ' '}
        exporter={exporter}
        onExport={canExport ? () => exporter.run(view.xlsx ?? '/kpi/status/drill.xlsx', params, 'UEP_Status.xlsx') : null}
      />
    </>
  )
}

const VIEWS = { list: ListView, status: StatusView }

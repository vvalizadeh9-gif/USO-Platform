// ICT / CRA filing › History (UEP-41): every filing round of the month, read
// only. A list card on the left (search, status, month; newest first, sortable,
// more rows load as it scrolls) and the round's detail on the right, in the
// same split as To fill. The server scopes every row (GET /acceptance/filings).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Icon from '../../components/Icon'
import { SegmentedControl } from '../../components/ui'
import { toPersianDigits } from '../../lib/persianDigits'
import EvidenceViewer from '../validation/EvidenceViewer'
import * as api from './api'
import { isTyping } from './filingModel'
import {
  STATUS_FILTERS,
  STATUS_PILL,
  appendPage,
  ariaSort,
  dayMonth,
  longDay,
  monthName,
  monthOptions,
  nextSort,
  sortRows,
} from './historyModel'

const message = (err) => err?.response?.data?.detail?.message || 'Could not load'
const NEAR_BOTTOM = 120

/** One month of rounds, paged by cursor; the last request wins. */
function useFilings({ authority, month, status, q }) {
  const [state, setState] = useState({ rows: [], total: 0, next: null, loading: true, error: null })
  const seq = useRef(0)
  const load = useCallback(() => {
    const mine = ++seq.current
    setState((s) => ({ ...s, loading: true, error: null }))
    api.fetchFilings({ authority, month, status, q: q || undefined })
      .then((d) => { if (mine === seq.current) setState({ rows: d.rows, total: d.total, next: d.next_cursor, loading: false, error: null }) })
      .catch((err) => { if (mine === seq.current) setState((s) => ({ ...s, loading: false, error: message(err) })) })
  }, [authority, month, status, q])
  const more = useCallback(() => {
    if (!state.next || state.loading) return
    const mine = seq.current
    setState((s) => ({ ...s, loading: true }))
    api.fetchFilings({ authority, month, status, q: q || undefined, cursor: state.next })
      .then((d) => { if (mine === seq.current) setState((s) => ({ ...s, rows: appendPage(s.rows, d.rows), next: d.next_cursor, loading: false })) })
      .catch((err) => { if (mine === seq.current) setState((s) => ({ ...s, loading: false, error: message(err) })) })
  }, [authority, month, status, q, state.next, state.loading])
  useEffect(() => { load() }, [load])
  return { ...state, reload: load, more }
}

function StatusPill({ status }) {
  const pill = STATUS_PILL[status] || STATUS_PILL.waiting
  return <span className={`fr-pill fh-pill is-${pill.tone}`}>{pill.label}</span>
}

function ResultChips({ techs }) {
  return (
    <span className="fh-results">
      {techs.map((t) => (
        <span key={t.tech} className={`fh-result is-${t.result}`}>
          <Icon name={t.result === 'approved' ? 'checkmark' : 'close'} size={16} />{t.tech}
          <span className="sr-only"> {t.result}</span>
        </span>
      ))}
    </span>
  )
}

function SortHeader({ label, col, sort, onSort, className }) {
  return (
    <th scope="col" aria-sort={ariaSort(sort, col)} className={className}>
      <button type="button" className="fh-sort" onClick={() => onSort(col)}>
        {label}
        {sort.key === col && <Icon name={sort.dir === 'asc' ? 'caret--up' : 'caret--down'} size={16} />}
      </button>
    </th>
  )
}

function Row({ row, selected, onSelect }) {
  return (
    <tr className={`fr-row${selected ? ' is-selected' : ''}`} aria-selected={selected} onClick={() => onSelect(row.submission_id)}>
      <td>
        <button type="button" className="fr-row-btn" aria-current={selected ? 'true' : undefined}
          onClick={(e) => { e.stopPropagation(); onSelect(row.submission_id) }}>
          <span className="fr-vname fa" dir="auto">{row.village_name || row.village_code}</span>
          <span className="fr-sub">{row.village_code}</span>
        </button>
      </td>
      <td className="fr-hide-sm">
        <span className="fr-site">{row.site_code}</span>
        <span className="fr-sub fa" dir="auto">{row.province}</span>
      </td>
      <td><ResultChips techs={row.techs} /></td>
      <td className="fr-hide-sm">
        <span className="fh-cell fa" dir="auto">{toPersianDigits(row.letter_no)}</span>
        <span className="fr-sub">{longDay(row.letter_date)}</span>
      </td>
      <td className="fr-hide-sm">
        <span className="fh-cell">{dayMonth(row.filed_at)}</span>
        <span className="fr-sub">{row.filed_by}</span>
      </td>
      <td className="fh-status-cell">
        <StatusPill status={row.status} />
        {row.status === 'returned' && row.review_comment && <span className="fr-sub fh-why">{row.review_comment}</span>}
      </td>
    </tr>
  )
}

function Toolbar({ query, onQuery, status, onStatus, month, onMonth, months }) {
  return (
    <div className="fr-toolbar fh-toolbar">
      <label className="fr-search">
        <Icon name="search" size={16} />
        <span className="sr-only">Search filings</span>
        <input value={query} placeholder="Village, site or letter no." onChange={(e) => onQuery(e.target.value)} />
      </label>
      <SegmentedControl options={STATUS_FILTERS} value={status} onChange={onStatus} label="Status" className="fh-seg" />
      <label className="fr-select fh-month">
        <span className="sr-only">Month</span>
        <select value={month} onChange={(e) => onMonth(e.target.value)}>
          {months.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
        </select>
      </label>
    </div>
  )
}

function HistoryList({ list, rows, selectedId, onSelect, sort, onSort, month, toolbar }) {
  const onScroll = (e) => {
    const el = e.currentTarget
    if (el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM) list.more()
  }
  return (
    <section className="fr-card fr-list" aria-label="Filings">
      {toolbar}
      <div className="fr-scroll" onScroll={onScroll}>
        {list.error && (
          <div className="fl-error" role="alert">
            <span>{list.error}</span>
            <button type="button" className="fr-btn fr-btn-sm" onClick={list.reload}>Retry</button>
          </div>
        )}
        {!list.error && !list.loading && rows.length === 0 && (
          <div className="fr-empty"><span>No filings in {monthName(month)}.</span></div>
        )}
        {rows.length > 0 && (
          <table className="fr-table fh-table">
            <colgroup>
              <col />
              <col className="fh-col-site fr-hide-sm" />
              <col className="fh-col-result" />
              <col className="fh-col-letter fr-hide-sm" />
              <col className="fh-col-filed fr-hide-sm" />
              <col className="fh-col-status" />
            </colgroup>
            <thead>
              <tr>
                <SortHeader label="Village" col="village" sort={sort} onSort={onSort} />
                <SortHeader label="Site · province" col="site" sort={sort} onSort={onSort} className="fr-hide-sm" />
                <th scope="col">Result</th>
                <SortHeader label="Letter" col="letter" sort={sort} onSort={onSort} className="fr-hide-sm" />
                <SortHeader label="Filed" col="filed" sort={sort} onSort={onSort} className="fr-hide-sm" />
                <SortHeader label="Status" col="status" sort={sort} onSort={onSort} />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <Row key={row.submission_id} row={row} selected={row.submission_id === selectedId} onSelect={onSelect} />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  )
}

function Field({ label, children, fa }) {
  return (
    <div className="fh-field">
      <span className="fr-caption">{label}</span>
      <span className={fa ? 'fa' : undefined} dir={fa ? 'auto' : undefined}>{children}</span>
    </div>
  )
}

function Chain({ steps }) {
  return (
    <div className="fh-chain">
      <span className="fr-caption">This filing</span>
      <ol className="fh-steps">
        {steps.map((s, i) => (
          <li key={`${s.title}-${i}`} className="fh-step">
            <span className={`fh-dot is-${s.dot}`} aria-hidden="true" />
            <span className="fh-step-text">
              <span className="fh-step-title">{s.title}</span>
              <span className="fr-sub fa" dir="auto">{[dayMonth(s.at), s.sub && toPersianDigits(s.sub)].filter(Boolean).join(' · ')}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** The round's read-only detail. */
function Detail({ id, onOpenFile }) {
  const [state, setState] = useState({ data: null, error: null })
  useEffect(() => {
    let live = true
    setState({ data: null, error: null })
    api.fetchFiling(id)
      .then((data) => { if (live) setState({ data, error: null }) })
      .catch((err) => { if (live) setState({ data: null, error: message(err) }) })
    return () => { live = false }
  }, [id])
  const d = state.data
  return (
    <section className="fr-card fr-panel fh-detail" aria-label="Filing detail" aria-busy={!d && !state.error ? true : undefined}>
      {state.error && <div className="fl-error" role="alert"><span>{state.error}</span></div>}
      {d && (
        <>
          <header className="fr-panel-head">
            <div className="fr-panel-title">
              <h2 className="fr-panel-name fa" dir="auto">{d.village_name || d.village_code}</h2>
              <span className="fr-panel-meta fa" dir="auto">{[d.village_code, d.site_code, d.province].filter(Boolean).join(' · ')}</span>
            </div>
            <StatusPill status={d.status} />
          </header>
          <div className="fr-panel-body fh-detail-body">
            <div className="fh-block">
              <span className="fr-caption">Result per technology</span>
              {d.techs.map((t) => (
                <div key={t.tech} className="fh-tech">
                  <b>{t.tech}</b>
                  <span className={`fh-result is-${t.result}`}>
                    <Icon name={t.result === 'approved' ? 'checkmark' : 'close'} size={16} />
                    {t.result === 'approved' ? 'Approved' : 'Rejected'}
                  </span>
                </div>
              ))}
            </div>
            <div className="fh-two">
              <Field label="Letter number" fa>{toPersianDigits(d.letter_no)}</Field>
              <Field label="Letter date">{longDay(d.letter_date)}</Field>
            </div>
            {d.evidence.length > 0 && (
              <div className="fh-files">
                {d.evidence.map((f, i) => (
                  <button key={f.id} type="button" className="fr-link" onClick={() => onOpenFile(d, i)}>
                    {f.role === 'scan' ? 'View letter scan' : f.filename}
                  </button>
                ))}
              </div>
            )}
            {d.comment && <Field label="Comment">{d.comment}</Field>}
            <Chain steps={d.chain} />
          </div>
          <footer className="fr-panel-foot fh-foot">
            <Icon name="locked" size={16} />
            <span>Read-only</span>
          </footer>
        </>
      )}
    </section>
  )
}

/** The evidence viewer's letter, from a round's detail. */
const letterOf = (d) => ({
  authority: d.authority, letter_number: d.letter_no, letter_date: d.letter_date,
  letter_date_shamsi: d.letter_date_shamsi, evidence: d.evidence,
})

export default function FilingHistory({ authority, params, setParam, onTotal }) {
  const months = useMemo(() => monthOptions(new Date()), [])
  const month = params.get('month') || months[0].key
  const status = params.get('status') || 'all'
  const [query, setQuery] = useState(params.get('hq') || '')
  const [q, setQ] = useState(query)
  useEffect(() => { const t = setTimeout(() => setQ(query), 250); return () => clearTimeout(t) }, [query])
  const list = useFilings({ authority, month, status, q })
  const [sort, setSort] = useState({ key: 'filed', dir: 'desc' })
  const rows = useMemo(() => sortRows(list.rows, sort.key, sort.dir), [list.rows, sort])
  const wanted = Number(params.get('filing')) || null
  const selected = rows.find((r) => r.submission_id === wanted) || rows[0] || null
  const [viewing, setViewing] = useState(null)

  useEffect(() => { onTotal?.(list.loading && !list.rows.length ? null : list.total) }, [list.total, list.loading, list.rows.length, onTotal])

  const select = useCallback((id) => { setViewing(null); setParam({ filing: id }) }, [setParam])

  // ↑ / ↓ move the selection.
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      if (e.target?.closest?.('[role="tablist"], [role="group"]')) return
      const i = rows.indexOf(selected)
      const next = rows[Math.min(rows.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))]
      if (!next) return
      e.preventDefault()
      select(next.submission_id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [rows, selected, select])

  const toolbar = (
    <Toolbar
      query={query}
      onQuery={(v) => { setQuery(v); setParam({ hq: v || null, filing: null }) }}
      status={status}
      onStatus={(v) => setParam({ status: v === 'all' ? null : v, filing: null })}
      month={month}
      onMonth={(v) => setParam({ month: v === months[0].key ? null : v, filing: null })}
      months={months}
    />
  )
  return (
    <div className="fr-grid">
      <div className="fr-left">
        {viewing ? (
          <section className="fr-card fh-viewer">
            <EvidenceViewer letter={letterOf(viewing.detail)} startAt={viewing.index} onClose={() => setViewing(null)} />
          </section>
        ) : (
          <HistoryList list={list} rows={rows} selectedId={selected?.submission_id} onSelect={select}
            sort={sort} onSort={(col) => setSort((s) => nextSort(s, col))} month={month} toolbar={toolbar} />
        )}
      </div>
      {selected
        ? <Detail key={selected.submission_id} id={selected.submission_id} onOpenFile={(detail, index) => setViewing({ detail, index })} />
        : <section className="fr-card fr-panel is-empty" aria-label="Filing detail" />}
    </div>
  )
}

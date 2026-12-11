// Insights › Month book (UEP-48): every month from Farvardin 1404, frozen at
// month end (23:59 Tehran time) and never recalculated. The strip shows each
// month's flow for the measure picked in the header; a click opens a month,
// shift-click compares it with the open one. The PM note is the only thing a
// frozen month lets anyone change (PM only, audited).
import { useCallback, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../../../api/client'
import PageHeader from '../../../components/PageHeader'
import Icon from '../../../components/Icon'
import CountUp from '../../../components/insights/CountUp'
import QueryTabs from '../../../components/insights/QueryTabs'
import { useDownload, useInsights } from '../../../components/insights/useInsights'
import { useFillPage } from '../../../components/pageMode'
import { useAuth } from '../../../context/AuthContext'
import { useToast } from '../../../context/ToastContext'
import { FEATURE, can } from '../../../lib/access'
import { RpCard } from '../shared/parts'
import { DEFAULT_MEASURE, deliveredRows, fmtGap, lockNote, selectMonth, stripBars, tilesWith, unitOf } from './model'
import '../../../styles/insights.css'

const fmt = (n) => (n == null ? '—' : Number(n).toLocaleString('en-US'))

export default function MonthBookPage() {
  const { user } = useAuth()
  const toast = useToast()
  useFillPage()
  const [params, setParams] = useSearchParams()
  const strip = useInsights('/month-book/months')
  const measures = strip.data?.measures ?? []
  const measure = measures.some((m) => m.key === params.get('measure')) ? params.get('measure') : DEFAULT_MEASURE
  const months = strip.data?.months ?? []
  const lastClosed = [...months].reverse().find((m) => !m.open)?.key ?? months.at(-1)?.key
  const month = params.get('month') || lastClosed
  const compare = params.get('compare')

  const pick = (key, shift) => {
    const next = selectMonth({ month, compare }, key, shift)
    const p = new URLSearchParams(params)
    p.set('month', next.month)
    if (next.compare) p.set('compare', next.compare)
    else p.delete('compare')
    setParams(p, { replace: true })
  }

  const onError = useCallback((message) => toast.error('Export failed', message), [toast])
  const pdf = useDownload(month ? `/month-book/${month}.pdf` : null, {}, `uep-month-book-${month}.pdf`, onError)
  const excel = useDownload('/kpi/month.xlsx', { month, by: 'all' }, `UEP-month-${month}.xlsx`, onError)
  const canExport = can(user, FEATURE.EXPORTS)

  return (
    <div className="ins ins-monthbook">
      <PageHeader
        title="Month book"
        note="frozen at each month end"
        tabs={measures.length > 0 && (
          <QueryTabs param="measure" label="Measure" value={measure} tabs={measures.map((m) => ({ id: m.key, label: m.label }))} />
        )}
        actions={canExport && month && (
          <>
            <button type="button" className="uep-page-header-btn" aria-label="Export to Excel" title="Export to Excel"
              onClick={excel.run} disabled={excel.busy}>
              <Icon name="download" size={16} />
            </button>
            <button type="button" className="uep-page-header-btn" aria-label="One-page PDF" title="One-page PDF"
              onClick={pdf.run} disabled={pdf.busy}>
              <Icon name="document" size={16} />
            </button>
          </>
        )}
      />
      <main className="ins-main">
        {strip.data ? (
          <>
            <Strip months={months} measure={measure} unit={measures.find((m) => m.key === measure)?.unit}
              month={month} compare={compare} onPick={pick} />
            {month && <Report key={month} month={month} compare={compare} />}
          </>
        ) : (
          <RpCard label="Month book" loading={strip.loading} error={strip.error} onRetry={strip.retry} />
        )}
      </main>
    </div>
  )
}

function Strip({ months, measure, unit, month, compare, onPick }) {
  const bars = stripBars(months, measure)
  return (
    <section className="ins-card ins-strip ins-rise" aria-label="Months">
      <h2 className="ins-h">Each month<span className="ins-h-r">{unit ?? ''} in the month · click to open, shift-click to compare</span></h2>
      <div className="ins-strip-bars" role="group" aria-label="Months">
        {bars.map((b, i) => {
          const state = b.key === month ? ' is-on' : b.key === compare ? ' is-cmp' : ''
          const title = b.open ? `${b.label}: open, freezes on its last day at 23:59 Tehran time` : `${b.label}: ${fmt(b.value)}${b.frozen ? ', frozen' : ''}`
          return (
            <button key={b.key} type="button" className={`ins-mb${b.open ? ' is-open' : ''}${state}`}
              aria-pressed={b.key === month} aria-label={title} title={title} style={{ '--i': i }}
              onClick={(e) => onPick(b.key, e.shiftKey)}>
              <span className="ins-mb-v num">{b.value == null ? '' : fmt(b.value)}</span>
              <span className="ins-mb-bar"><i style={{ height: `${b.height}%` }} /></span>
              <span className="ins-mb-l">{b.label.split(' ')[0].slice(0, 3)}<small>{String(b.year).slice(2)}</small></span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function Report({ month, compare }) {
  const { data, error, loading, retry } = useInsights(`/month-book/${month}`)
  const other = useInsights(compare ? `/month-book/${compare}` : null).data
  const [view, setView] = useState(null)
  const shown = view ?? data
  if (!shown) return <RpCard label="Month" loading={loading} error={error} onRetry={retry} />
  const tiles = tilesWith(shown, compare ? other : null)
  const delivered = deliveredRows(shown, compare ? other : null)
  return (
    <section className="ins-report" aria-label={shown.month.label}>
      <div className="ins-lock ins-rise">
        <Icon name={shown.open ? 'time' : 'locked'} size={16} />
        <b>{shown.month.label}</b>
        <span>{lockNote(shown)}</span>
        {compare && other && <span className="ins-pill is-n">Compared with {other.month.label}</span>}
      </div>
      <div className="ins-tiles">
        {tiles.map((t, i) => (
          <div key={t.key} className="ins-ch ins-rise is-done" style={{ '--i': i + 1 }}>
            <span className="ins-label">{t.label}</span>
            <CountUp value={t.value} className="ins-mid num" />
            <span className="ins-sub">
              {unitOf(t)}{t.villages != null && ` · ${fmt(t.villages)} villages`}
            </span>
            <span className="ins-sub">
              {t.pip == null ? 'No PIP' : `PIP ${fmt(t.pip)}`}
              {t.gap != null && <> · <span className={`ins-pill ${t.gap >= 0 ? 'is-ok' : 'is-bad'}`}>{fmtGap(t.gap)}</span></>}
              {t.change && <> · <span className="ins-pill is-n">{t.change} vs then</span></>}
            </span>
          </div>
        ))}
      </div>
      <div className="ins-rep-grid">
        <Note view={shown} month={month} onSaved={setView} />
        <div className="ins-card ins-rise" style={{ '--i': 7 }}>
          <h2 className="ins-h">Who delivered it<span className="ins-h-r">contractors, by points</span></h2>
          <Table label="Who delivered it" cols={['Contractor', 'DT done', 'Approvals', 'Points', ...(compare ? ['Points then'] : [])]}
            rows={delivered.map((r) => [r.name, fmt(r.dt), fmt(r.approvals), fmt(r.points), ...(compare ? [fmt(r.pointsThen)] : [])])} />
        </div>
        <div className="ins-card ins-rise" style={{ '--i': 8 }}>
          <h2 className="ins-h">Running total at month end</h2>
          <Table label="Running total" cols={['Measure', 'Actual', 'PIP', 'Gap']}
            rows={shown.running.map((r) => [r.label, fmt(r.actual), fmt(r.pip), r.gap == null ? '—' : fmtGap(r.gap)])} />
        </div>
        <div className="ins-card ins-rise" style={{ '--i': 9 }}>
          <h2 className="ins-h">Coordinators<span className="ins-h-r">letters filed and validated</span></h2>
          <Table label="Coordinators" cols={['Coordinator', 'Filed', 'Validated']}
            rows={shown.coordinators.map((r) => [r.name, fmt(r.filed), fmt(r.validated)])} />
        </div>
      </div>
    </section>
  )
}

function Table({ label, cols, rows }) {
  if (!rows.length) return <p className="ins-empty">Nothing in this month.</p>
  return (
    <div className="ins-tbl is-short" role="region" aria-label={label} tabIndex={0}>
      <table className="ins-table">
        <thead><tr>{cols.map((c, i) => <th key={c} scope="col" className={i ? 'n' : undefined}>{c}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]}>{r.map((v, i) => <td key={cols[i]} className={i ? 'n num' : undefined} dir={i ? undefined : 'auto'}>{v}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** The PM note: the only editable thing in a frozen month. */
function Note({ view, month, onSaved }) {
  const toast = useToast()
  const [text, setText] = useState(view.note ?? '')
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const editable = view.can_edit && view.frozen
  const save = async () => {
    setSaving(true)
    try {
      const { data } = await api.put(`/month-book/${month}/note`, { note: text })
      onSaved(data)
      setEditing(false)
    } catch (err) {
      toast.error('Could not save the note', err?.response?.data?.detail ?? 'Try again.')
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="ins-card ins-note-card ins-rise" style={{ '--i': 6 }}>
      <h2 className="ins-h">
        PM note
        {editable && !editing && (
          <button type="button" className="ins-h-r" onClick={() => setEditing(true)}>{view.note ? 'Edit' : 'Add a note'}</button>
        )}
      </h2>
      {editing ? (
        <>
          <textarea className="ins-textarea" value={text} maxLength={2000} rows={4} aria-label="PM note"
            onChange={(e) => setText(e.target.value)} />
          <div className="ins-row">
            <button type="button" className="ins-wide" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save note'}</button>
            <button type="button" className="ins-ghost" onClick={() => { setText(view.note ?? ''); setEditing(false) }}>Cancel</button>
          </div>
        </>
      ) : (
        <p className={view.note ? 'ins-note-text' : 'ins-note'}>
          {view.note || (view.frozen ? 'No note for this month.' : 'A note can be added once the month is frozen.')}
        </p>
      )}
    </div>
  )
}

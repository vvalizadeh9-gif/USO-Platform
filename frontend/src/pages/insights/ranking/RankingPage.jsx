// Insights › Ranking (UEP-70, Design C "butterfly"): three leagues side by
// side, each row Qty approved (left) | rank and name | Score (right). The
// score is 40 plan + 40 completion + 20 quality; approvals only.
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE, can } from '../../../lib/access'
import DrillPanel from '../../home/DrillPanel'
import { useFillPage } from '../../../components/pageMode'
import { SHAMSI_MONTHS, currentShamsiPeriod } from '../../../lib/shamsi'
import PerfHeader from '../shared/PerfHeader'
import { useRpData } from '../shared/hooks'
import { RpCard } from '../shared/parts'
import { GROUPS, PARTS, RANK_BY, TECHS, partsText, rankPeople, readState, widths, writeState } from './scoreModel'
import '../shared/rolesPerformance.css'
import './ranking.css'

const NOW = currentShamsiPeriod() ?? { year: 1405, month: 1 }

function Seg({ label, options, value, onChange }) {
  return (
    <div className="rk-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.key} type="button" aria-pressed={value === o.key} onClick={() => onChange(o.key)}>{o.label}</button>
      ))}
    </div>
  )
}

function MonthBar({ state, onPick }) {
  const status = (m) => (state.year > NOW.year || (state.year === NOW.year && m > NOW.month) ? 'future'
    : state.year === NOW.year && m === NOW.month ? 'open' : 'closed')
  return (
    <div className="rk-months" role="group" aria-label="Month">
      {SHAMSI_MONTHS.map((name, i) => (
        <button key={name} type="button" data-status={status(i + 1)} aria-pressed={state.month === i + 1}
          disabled={status(i + 1) === 'future'} onClick={() => onPick(i + 1)}>{name}</button>
      ))}
      <button type="button" className="rk-ytd" aria-pressed={state.month === 0} onClick={() => onPick(0)}>Year to date</button>
    </div>
  )
}

function Row({ person, best, index, onOpen }) {
  const w = widths(person, best)
  return (
    <li className="rk-row" style={{ animationDelay: `${index * 35}ms` }} data-last={person.last ? '' : undefined} aria-label={`${person.rank}. ${person.name}: ${person.qty} villages approved, score ${person.score}. ${partsText(person)}`}>
      <button type="button" className="rk-qty" disabled={!person.qty} onClick={onOpen}
        aria-label={`${person.name}: ${person.qty} villages approved. Show them`}><b className="tnum">{person.qty.toLocaleString('en-US')}</b>
        <i className="rk-bar rk-bar-qty" style={{ width: `${w.qty}%` }} /></button>
      <span className="rk-who"><span className="rk-rank tnum">{person.rank === 1 ? '★' : person.rank}</span>
        <span className="rk-name" dir="auto">{person.name}</span></span>
      <span className="rk-score" title={partsText(person)}>
        <span className="rk-stack">
          {w.parts.map((p) => <i key={p.key} className={`rk-bar rk-bar-${p.tone}`} style={{ width: `${p.width}%` }} />)}
        </span>
        <b className="tnum">{person.score.toFixed(1)}</b>
      </span>
    </li>
  )
}

function League({ group, people, by, onOpen }) {
  const rows = rankPeople(people, by)
  const best = Math.max(0, ...rows.map((r) => r.qty))
  return (
    <section className="rk-col" aria-label={group.label}>
      <h2>{group.label}</h2>
      <div className="rk-cols-head"><span>Qty approved</span><span /><span>Score</span></div>
      {rows.length === 0 ? <p className="rk-empty">Nobody in this league yet.</p> : (
        <ol className="rk-list">{rows.map((p, i) => <Row key={p.name} person={p} best={best} index={i} onOpen={() => onOpen(group, p)} />)}</ol>
      )}
    </section>
  )
}

function HowItWorks() {
  const [open, setOpen] = useState(false)
  return (
    <div className="rk-how">
      <button type="button" className="rk-chip" aria-expanded={open} onClick={() => setOpen((o) => !o)}>How the score works</button>
      {open && (
        <div className="rk-strip" role="region" aria-label="How the score works">
          <p><b>Plan, 40.</b> Villages approved in the period against the plan, at most 100%.</p>
          <p><b>Completion, 40.</b> Approved to date, with the national rate counted as 100 villages, so a small or a big portfolio is fair.</p>
          <p><b>Quality, 20.</b> One minus returned over filed in the period.</p>
          <p><b>Qty.</b> Villages approved in the period. A part with no plan or no filings is left out and the rest is scaled to 100.</p>
          <p className="rk-legend">{PARTS.map((p) => <span key={p.key}><i className={`rk-bar rk-bar-${p.tone}`} />{p.label} {p.max}</span>)}</p>
        </div>
      )}
    </div>
  )
}

export default function RankingPage() {
  useFillPage()
  const { user } = useAuth()
  const [views, setViews] = useState([])
  const [params, setParams] = useSearchParams()
  const state = readState(params, NOW)
  const update = (patch) => setParams(writeState({ ...state, ...patch }, NOW))
  const { data, error, loading, retry } = useRpData('/kpi/ranking/score', {
    tech: state.tech, year: state.year, ...(state.month ? { month: state.month } : {}),
  })
  const open = (group, person) => setViews([{
    kind: 'status', title: person.name, crumb: group.label, unit: 'villages',
    endpoint: '/kpi/ranking/score/drill', xlsx: '/kpi/ranking/score/drill.xlsx',
    params: { group: group.key, person: person.name, tech: state.tech, year: state.year, ...(state.month ? { month: state.month } : {}) },
  }])
  return (
    <div className="rp">
      <PerfHeader tab="ranking" />
      <div className="rp-body rk-body">
        <div className="rk-controls">
          <Seg label="Approvals" options={TECHS} value={state.tech} onChange={(tech) => update({ tech })} />
          <MonthBar state={state} onPick={(month) => update({ month })} />
          <Seg label="Rank by" options={RANK_BY} value={state.by} onChange={(by) => update({ by })} />
          <HowItWorks />
        </div>
        {data ? (
          <div className="rk-grid">
            {GROUPS.map((g) => <League key={g.key} group={g} people={data.groups[g.key] ?? []} by={state.by} onOpen={open} />)}
          </div>
        ) : <RpCard label="Ranking" loading={loading} error={error} onRetry={retry} />}
      </div>
      <DrillPanel views={views} canExport={can(user, FEATURE.EXPORTS)}
        onPush={(v) => setViews((vs) => [...vs, v])} onBack={() => setViews((vs) => vs.slice(0, -1))} onClose={() => setViews([])} />
    </div>
  )
}

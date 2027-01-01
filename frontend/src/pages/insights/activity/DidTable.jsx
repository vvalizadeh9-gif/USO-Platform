import { useEffect, useRef, useState } from 'react'
import Glyph from '../../../components/insights-kit/Glyph'
import WordSwitch from '../../../components/insights-kit/WordSwitch'
import { fmtCount } from '../../../components/insights-kit/format'
import { useShowTip, useTip } from '../../../components/insights-kit/tip'
import { dayMonth, longDay, shamsiDayMonth, spanWords } from '../../../lib/dayWords'
import { isoToDay } from '../../../lib/shamsi'
import { shortName } from '../map/coverageMap'
import { LENSES, TABS, lastWork, ordered, tabOf, villages } from './board'

/**
 * One line for each name: what it did in these days, step by step, and its
 * last 14 days. Nothing about what waits, and no judgement.
 *
 * @param {{ data: object, view: object, span: object, own: boolean, onPick: (who: string | null, step: string | null) => void,
 *   onTab: (tab: string) => void, onLens: (lens: string) => void }} props
 */
export default function DidTable({ data, view, span, own, onPick, onTab, onLens }) {
  const [query, setQuery] = useState('')
  const box = useRef(null)
  const showTip = useShowTip()
  useEffect(() => { showTip(null) }, [showTip, data])
  useEffect(() => { if (view.who) box.current?.querySelector('.is-on')?.scrollIntoView?.({ block: 'nearest' }) }, [view.who])
  const columns = tabOf({ tab: data.work }).columns
  const days = data.days.map(isoToDay)
  const rows = ordered(data.rows, columns).filter((row) => row.label.toLowerCase().includes(query.trim().toLowerCase()))
  const most = columns.map(({ of }) => Math.max(1, ...data.rows.map(of)))
  return (
    <section className="ik-card di-card" aria-label={own ? 'Your provinces' : 'What each one did'}>
      <header>
        <WordSwitch small label="Work" options={TABS} value={view.tab} onChange={onTab} />
        {!own && (
          <div className="di-tools">
            <label className="di-find"><Glyph name="search" size={14} /><input type="search" aria-label="Find a name" placeholder="Find a name" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
            <label className="di-by">
              <select aria-label="Show" value={view.lens} onChange={(e) => { setQuery(''); onLens(e.target.value) }}>{LENSES.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}</select>
              <Glyph name="chevron" size={14} />
            </label>
          </div>
        )}
      </header>
      <div ref={box} className={`di-rows is-${columns.length}`} role="group" aria-label="Names, scrolls">
        <Head data={data} view={view} span={span} days={days} columns={columns} onPick={onPick} />
        {rows.map((row, i) => <Row key={row.key} row={row} order={i} view={view} span={span} days={days} columns={columns} most={most} onPick={onPick} />)}
        {!rows.length && <p className="ax-none">No name like “{query}”.</p>}
      </div>
    </section>
  )
}

function Head({ data, view, span, days, columns, onPick }) {
  const wide = data.work !== 'all'
  return (
    <div className="di-row is-head">
      <span>{data.work === 'dt' ? 'Drive test' : 'Villages'}<small>{spanWords(span.from, span.to, shamsiDayMonth)}</small></span>
      {columns.map(({ key, name, look, of }) => (
        <button key={key} type="button" className={`is-${look}`} aria-pressed={!view.who && view.step === key} onClick={() => onPick(null, key)}>
          <span><i />{name}</span><b>{fmtCount(of(data.totals))}</b>
        </button>
      ))}
      <span>{wide ? `Work in the last ${days.length} days` : `Last ${days.length} days`}{wide && <small>{spanWords(days[0], days.at(-1))}</small>}</span>
    </div>
  )
}

function Row({ row, order, view, span, days, columns, most, onPick }) {
  const tip = useTip()
  const counts = columns.map(({ of }) => of(row))
  const none = !counts.some(Boolean)
  const top = Math.max(4, ...row.days)
  const on = view.who === row.key
  return (
    <div className={`di-row${none ? ' is-none' : ''}${view.who ? (on ? ' is-on' : ' is-dim') : ''}`} style={{ '--i': Math.min(order, 8) }}>
      <button type="button" className="mo-name" aria-pressed={on && !view.step} title={row.label} onClick={() => onPick(row.key, null)}>
        <b dir="auto">{view.lens === 'province' ? shortName(row.label) : row.label}</b><small>{lastWork(row, span.today)}</small>
      </button>
      {none ? <span className="di-none">Nothing in these days</span> : columns.map(({ key, name, look }, i) => (
        <button key={key} type="button" className={`di-cell is-${look}`} disabled={!counts[i]} aria-pressed={on && view.step === key}
          aria-label={`${row.label}, ${name}: ${fmtCount(counts[i])}`} onClick={() => onPick(row.key, key)}>
          <b>{fmtCount(counts[i])}</b><u><i style={{ width: `${(counts[i] / most[i]) * 100}%` }} /></u>
        </button>
      ))}
      <span className="di-days">
        <span className="mo-days" aria-hidden="true">
          {days.map((day, i) => (
            <i key={day} className={day >= span.from ? 'is-in' : undefined} style={{ '--h': row.days[i] / top }} data-off={!row.days[i] || undefined}
              {...tip({ title: `${longDay(day)}, ${shamsiDayMonth(day)}`, rows: [{ label: 'Done', value: villages(row.days[i]) }] })} />
          ))}
        </span>
        <small>{row.days.filter(Boolean).length} of {days.length} days<span className="sr-only"> with work, until {dayMonth(days.at(-1))}</span></small>
      </span>
    </div>
  )
}

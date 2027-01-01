// Admin › User activity (UEP-48, redrawn in UEP-124): who uses UEP, day by
// day. The PM only. Read from the audit log: an action is any audit row with
// a user (not the session rows); opening a page is not recorded.
import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useInsights } from '../../../components/insights/useInsights'
import DayPicker from '../../../components/insights-kit/DayPicker'
import Glyph from '../../../components/insights-kit/Glyph'
import InsightsPage from '../../../components/insights-kit/InsightsPage'
import { InsightsFailed } from '../../../components/insights-kit/PageStates'
import WordSwitch from '../../../components/insights-kit/WordSwitch'
import { useEscape } from '../../../components/insights-kit/useEscape'
import { spanWords } from '../../../lib/dayWords'
import { isoToDay } from '../../../lib/shamsi'
import Heatmap from './Heatmap'
import { PersonCard, QuietCard } from './SideCards'
import { ORDERS, RANGES, STEPS, groupsOf, ordered, peopleOf, readView, summaryParams, writeView } from './model'
import '../../../styles/activity.css'
import '../../../styles/user-activity.css'

/** Two years of days to choose from; the server takes at most 92 at once. */
const REACH = 730

export default function ActivityPage() {
  const [params, setParams] = useSearchParams()
  const view = useMemo(() => readView(params), [params])
  const change = useCallback((next, options) => setParams(writeView({ ...view, ...next }), options), [setParams, view])
  const pick = useCallback((who, day) => change({ who, day }, { replace: true }), [change])
  const [calendar, setCalendar] = useState(false)
  const { data, error, retry } = useInsights('/admin/activity/summary', summaryParams(view))
  useEscape(Boolean(view.who), () => pick(null, null))
  const span = data && { from: isoToDay(data.from), to: isoToDay(data.to), today: isoToDay(data.today), first: isoToDay(data.today) - REACH, most: data.max_days }

  const setRange = (range) => {
    if (range === 'custom') {
      if (span) change({ range, from: span.from, to: span.to, day: null })
    } else change({ range, from: null, to: null, day: null })
    setCalendar(range === 'custom')
  }
  return (
    <InsightsPage title="User activity" className="is-calm"
      switcher={<WordSwitch label="Period" options={RANGES} value={view.range} onChange={setRange} />}
      filters={(
        <DayPicker label={span && `${spanWords(span.from, span.to)} ${data.to.slice(0, 4)}`} days={span} open={calendar} onOpen={setCalendar}
          onTake={(from, to) => { setCalendar(false); change({ range: 'custom', from, to, day: null }) }} />
      )}>
      {!data && (error ? <InsightsFailed onRetry={retry} what="User activity" /> : <Bones />)}
      {data && <Board data={data} view={view} change={change} pick={pick} />}
    </InsightsPage>
  )
}

function Bones() {
  return (
    <>
      <div className="mo-board">{['days', 'side'].map((key) => <div key={key} className="ik-card ik-bones"><i /><i /></div>)}</div>
      <p className="sr-only" role="status">Loading User activity</p>
    </>
  )
}

function Board({ data, view, change, pick }) {
  const [query, setQuery] = useState('')
  const people = useMemo(() => peopleOf(data.rows), [data])
  const groups = groupsOf(people)
  const days = data.days.map(({ date }) => isoToDay(date))
  const who = people.find((row) => row.user_id === view.who)
  const day = view.day !== null && days.includes(view.day) ? view.day : null
  const shown = ordered(people, view.order)
    .filter((row) => (view.group === 'all' || row.group === view.group) && row.name.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <div className="mo-board us-board">
      <section className="ik-card us-card" aria-label="Use of UEP, day by day">
        <header>
          <WordSwitch small label="Role" options={[{ value: 'all', label: 'All' }, ...groups.map(({ value, label, short }) => ({ value, label: short ?? label }))]} value={view.group} onChange={(group) => change({ group })} />
          <div className="di-tools">
            <label className="di-find"><Glyph name="search" size={14} /><input type="search" aria-label="Find a name" placeholder="Find a name" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
            <label className="di-by">
              <select aria-label="Order" value={view.order} onChange={(e) => change({ order: e.target.value })}>{ORDERS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}</select>
              <Glyph name="chevron" size={14} />
            </label>
          </div>
        </header>
        <Heatmap rows={shown} groups={view.group === 'all' ? groups : null} days={days} quiet={data.quiet_days} who={who?.user_id} day={day} onPick={pick} />
        <p className="us-key">
          <span><i className="is-0" />Not in UEP</span><span><i className="is-in" />Only signed in</span>
          {STEPS.map(([from, name], i) => <span key={from}><i className={`is-${i + 1}`} />{name}{i === STEPS.length - 1 && ' actions'}</span>)}
        </p>
      </section>
      {who
        ? <PersonCard key={`${who.user_id} ${day}`} row={who} days={days} day={day} onClose={() => pick(null, null)} onAll={() => pick(who.user_id, null)} />
        : <QuietCard people={people} days={days.length} quiet={data.quiet_days} onPick={(row) => pick(row.user_id, null)} />}
    </div>
  )
}

import { useCallback, useId, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Legend } from '../../components/insights-kit/InsightsCard'
import InsightsPage from '../../components/insights-kit/InsightsPage'
import { InsightsFailed } from '../../components/insights-kit/PageStates'
import SelectField from '../../components/insights-kit/SelectField'
import GlidingTabs from '../../components/work-kit/GlidingTabs'
import SortList from '../../components/work-kit/SortList'
import WorkBones from '../../components/work-kit/WorkBones'
import WorkCard, { EmptyNote } from '../../components/work-kit/WorkCard'
import { pressSort, sortedBy } from '../../components/work-kit/listSort'
import { currentShamsiPeriod } from '../../lib/shamsi'
import { useExport } from '../dtapp/useExport'
import HistoryChart from './HistoryChart'
import { ALL, BEHIND_PERCENT, contractorYear, monthsOfAll, worstFirst, yearRequest } from './history'
import { STREAMS, streamOf } from './streams'
import { useReads } from '../../lib/useReads'

/** How many years the page offers, the running one first. */
const YEARS = 4
const rowKey = (row) => row.id
const SORTS = { name: (c) => c.name, pct: (c) => c.total.pct ?? Infinity }

/** The sites each contractor held per month, from the scorecard, and all of
 * them together: `{ [contractorId | 'all']: { [month]: number } }`. */
function assignedBy(scorecard) {
  const held = { [ALL]: {} }
  for (const m of scorecard?.months ?? []) {
    held[ALL][m.shamsi_month] = m.available
    for (const row of m.rows ?? []) (held[row.contractor_id] ??= {})[m.shamsi_month] = row.available
  }
  return held
}

function Share({ pct }) {
  if (pct == null) return <span className="pl-share is-none">No plan yet</span>
  return (
    <span className={`pl-share${pct < BEHIND_PERCENT ? ' is-low' : ''}`}>
      <u aria-hidden="true"><i style={{ width: `${Math.min(100, pct)}%` }} /></u><b>{pct}%</b>
    </span>
  )
}

const COLUMNS = [
  { key: 'name', label: 'Contractor', cell: (c) => <span className="wk-two"><b><bdi>{c.name}</bdi></b></span> },
  { key: 'pct', label: 'Delivered of plan', className: 'pl-c-share', cell: (c) => <Share pct={c.total.pct} /> },
]

/** History: what every contractor delivered of its plan in one Shamsi year,
 * worst first, and the chosen one month by month. */
export default function HistoryPage() {
  const [params, setParams] = useSearchParams()
  const now = currentShamsiPeriod()?.year
  const stream = streamOf(params.get('stream'))
  const year = Number(params.get('year')) || now
  const put = (key, value) => setParams((old) => { const next = new URLSearchParams(old); next.set(key, value); return next }, { replace: true })
  const isDt = stream.key === 'DT'

  const { data, error, reload } = useReads([yearRequest(stream.year, year)])
  // Only drive tests have an assignment. Without it the chart goes on.
  const scorecard = useReads(isDt ? [{ url: '/pip/scorecard', params: { year } }] : [])
  const exportRequest = useCallback(() => ({
    url: '/pip/scorecard.xlsx', params: { period: 'year', year, month: 1 }, name: `monthly-plan-${year}.xlsx`,
  }), [year])
  const { onExport, exporting } = useExport(exportRequest)

  const [picked, setPicked] = useState(ALL)
  const [sort, setSort] = useState({ key: 'pct', dir: 1 })
  const months = data?.[0]?.[stream.year]?.months
  const people = useMemo(() => worstFirst(months), [months])
  const chosen = people.find((c) => c.id === picked) ?? { id: ALL, name: 'All contractors' }
  const held = isDt ? assignedBy(scorecard.data?.[0])[chosen.id] : null
  const hasBase = isDt && Object.keys(held ?? {}).length > 0
  const all = monthsOfAll(months)
  const yearOf = contractorYear(chosen.id === ALL ? all : months, chosen.id, hasBase ? held : null)
  const id = useId()

  const everybody = (
    <tr className={chosen.id === ALL ? 'is-chosen' : undefined} onClick={() => setPicked(ALL)}>
      <th scope="row"><button type="button" className="wk-two" aria-pressed={chosen.id === ALL}><b>All contractors</b></button></th>
      <td className="pl-c-share"><Share pct={contractorYear(all, ALL).total.pct} /></td>
    </tr>
  )
  const years = Array.from({ length: YEARS }, (_, i) => String(now - i))
  return (
    <InsightsPage title="Plan history" className="pl-page" view={`${stream.key} ${year} ${chosen.id}`} onExport={onExport} exporting={exporting}
      switcher={<GlidingTabs label="Plan" value={stream.key} onChange={(key) => put('stream', key.toLowerCase())} options={STREAMS.map((s) => ({ value: s.key, label: s.name }))} />}
      filters={<SelectField label="Year" value={String(year)} changed={year !== now} options={years.map((y) => ({ value: y, label: y }))} onChange={(y) => put('year', y)} />}>
      {error === 'denied' && <div className="ik-card"><EmptyNote title="The history is not open to your account">Ask an administrator if you need it.</EmptyNote></div>}
      {error === 'failed' && <InsightsFailed what="The history" onRetry={reload} />}
      {!error && !data && <WorkBones />}
      {data && !people.length && <div className="ik-card"><EmptyNote title={`Nothing planned in ${year}`}>Choose another year above.</EmptyNote></div>}
      {data && people.length > 0 && (
        <div className="wk-work is-wide-list">
          <WorkCard label="Contractors" className="pl-people">
            <SortList label="Contractors, delivered of plan" rows={sortedBy(people, sort, SORTS)} rowKey={rowKey} columns={COLUMNS}
              sort={sort} onSort={(key) => setSort(pressSort(sort, key))} chosen={chosen.id} onChoose={(c) => setPicked(c.id)} foot={everybody} />
          </WorkCard>
          <WorkCard labelledBy={id}
            head={(
              <header className="wk-head">
                <h2 id={id}><bdi>{chosen.name}</bdi></h2>
                <Legend items={[...(hasBase ? [{ mark: 'basket', label: 'Assigned' }] : []), { mark: 'accepted', label: 'Delivered' }, { mark: 'plan', label: 'Plan' }, { mark: 'missed', label: 'Missed' }]} />
                <p>{stream.name}, {stream.unit} a month in {year}</p>
              </header>
            )}>
            <HistoryChart key={`${stream.key}${year}`} data={yearOf} hasBase={hasBase} />
          </WorkCard>
        </div>
      )}
    </InsightsPage>
  )
}

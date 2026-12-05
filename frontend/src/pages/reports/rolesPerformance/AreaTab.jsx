// Area (PM, Viewer) and My area (everyone else): where things stand today,
// against national.
//
// Left, the scope's pipeline (Total villages, then five measures of equal
// weight); right, every member of one breakdown ranked on the selected
// measure by its gap to national, furthest behind first. A row opens
// Lifecycle Gaps with its lens and key.
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { SegmentedControl } from '../../../components/ui'
import { useToast } from '../../../context/ToastContext'
import { useAuth } from '../../../context/AuthContext'
import DateText from '../../../components/DateText'
import MeasureList from './MeasureList'
import PerfHeader from './PerfHeader'
import RankBar from './RankBar'
import ScopePicker from './ScopePicker'
import { useExport, useRpData } from './hooks'
import { IconTile, Num, RpCard } from './parts'
import {
  AREA_DEFAULT_MEASURE,
  AREA_MEASURES,
  BREAKDOWNS,
  SCOPE_GROUPS,
  fmtCount,
  fmtGap,
  fmtRate,
  gapPoints,
  gapsLink,
  pendingOf,
  rankLabel,
  rankRows,
  scopeParams,
  scopeValue,
} from './model'

/** How many rows furthest behind national have their gap in danger ink. */
const LOUD_BEHIND = 3

/** UEP-40: DT-done villages still waiting for each approval, in the order of
 * the approved rows. Information, not a measure to rank on. */
const PENDING_ROWS = [
  { key: 'full_pending', label: 'Fully pending' },
  { key: 'ict_pending', label: 'ICT pending' },
  { key: 'cra_pending', label: 'CRA pending' },
]

export default function AreaTab({ scope, onScope, search }) {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [breakdown, setBreakdown] = useState(null)
  // A new scope starts on its own default breakdown (its kind is not offered).
  const scopeKey = scopeValue(scope)
  useEffect(() => setBreakdown(null), [scopeKey])
  const query = { ...scopeParams(scope), ...(breakdown ? { breakdown } : {}) }
  const { data, error, loading, retry } = useRpData('/kpi/area', query)
  const onExportError = useCallback((message) => toast.error('Export failed', message), [toast])
  const exporter = useExport('/kpi/area.xlsx', query, 'UEP-roles-area.xlsx', onExportError)

  // A contractor's pipeline starts at what is assigned to it, with no On air
  // row (UEP-38).
  const { user } = useAuth()
  const own = user?.role?.name === 'Contractor'
  const measures = own ? AREA_MEASURES.filter((m) => m.key !== 'onair') : AREA_MEASURES

  const asked = params.get('measure')
  const measure = measures.some((m) => m.key === asked) ? asked : AREA_DEFAULT_MEASURE
  const setMeasure = (key) => {
    const next = new URLSearchParams(params)
    next.set('measure', key)
    setParams(next, { replace: true })
  }
  const scoped = Boolean(data && data.scope.lens !== 'country')

  return (
    <>
      <PerfHeader
        tab="area"
        scopeLabel={scopeKind(data?.scope ?? scope)}
        title={<ScopePicker scope={scope} onChange={onScope} />}
        chip={data?.scope?.chip}
        subtitle={<>Today · as of the last CPM import {data?.as_of ? <DateText value={data.as_of} /> : 'not yet run'}</>}
        search={search}
        onExport={exporter.run}
        exporting={exporter.busy}
      />
      <div className="rp-body rp-split">
        {data ? (
          <MeasureList
            label="Pipeline"
            value={measure}
            onChange={setMeasure}
            groups={[{
              key: 'pipeline',
              title: 'Pipeline',
              icon: 'chart--column',
              unit: 'villages',
              rows: [
                {
                  key: 'villages',
                  label: own ? 'Assigned' : 'Total villages',
                  kind: 'info',
                  value: <Num>{fmtCount(data.totals.villages)}</Num>,
                },
                ...measures.map((m) => ({
                  key: m.key,
                  label: m.label,
                  kind: 'even',
                  value: <Num>{fmtCount(data.totals[m.key].count)}</Num>,
                  sub: (
                    <RateLine rate={data.totals[m.key].rate} national={data.national[m.key]}
                      scoped={scoped} />
                  ),
                })),
              ],
            }, {
              key: 'pending',
              title: 'Pending',
              icon: 'time',
              unit: 'villages',
              rows: PENDING_ROWS.map((p) => ({
                key: p.key,
                label: p.label,
                kind: 'info',
                compact: true,
                value: <Num>{fmtCount(data.totals[p.key] ?? 0)}</Num>,
              })),
            }]}
          />
        ) : (
          <RpCard className="rp-measures" label="Pipeline" loading={loading} error={error}
            onRetry={retry} />
        )}
        <RpCard className="rp-panel" label={data && data.national[measure] == null ? 'Ranking' : 'Ranking against national'} loading={loading && !data}
          error={error} onRetry={retry}>
          {data && (
            <Ranking
              data={data}
              measure={measure}
              breakdown={data.breakdown}
              onBreakdown={setBreakdown}
            />
          )}
        </RpCard>
      </div>
    </>
  )
}

/** A row's two counts for the selected measure: done, then pending. */
function Figures({ row, measure }) {
  return (
    <>
      <span className="rp-rank-count">
        <Num>{fmtCount(row.measures[measure].count)}</Num>
        <small> done</small>
      </span>
      <span className="rp-rank-count">
        <Num>{fmtCount(pendingOf(row.measures, row.villages, measure))}</Num>
        <small> pending</small>
      </span>
    </>
  )
}

/** The eyebrow's scope: "Whole country", or the kind of thing chosen. */
function scopeKind(scope) {
  if (!scope || scope.lens === 'country') return 'Whole country'
  return SCOPE_GROUPS.find((g) => g.lens === scope.lens)?.one ?? 'Whole country'
}

/** "94%", and when scoped " · +3 pts" against national. */
function RateLine({ rate, national, scoped }) {
  const gap = fmtGap(gapPoints(rate, national))
  return (
    <>
      <Num>{fmtRate(rate)}</Num>
      {scoped && national != null && (
        <> · <Num className={`rp-gap rp-gap-${gap.tone}`}>{gap.text}</Num></>
      )}
    </>
  )
}

function Ranking({ data, measure, breakdown, onBreakdown }) {
  const info = AREA_MEASURES.find((m) => m.key === measure)
  const noun = BREAKDOWNS[breakdown]
  const national = data.national[measure]
  // A contractor has no national rate to compare with (UEP-37).
  const compares = national != null
  const { compared, low, behind } = rankRows(data.rows, measure, national)

  return (
    <>
      <header className="rp-panel-head">
        <IconTile name={info.icon} large />
        <div className="rp-panel-titles">
          <h2 className="rp-panel-title">{info.label} by {noun.one}</h2>
          <p className="rp-panel-sub">{compares ? 'Behind national first' : 'Lowest first'}</p>
        </div>
        {compares && compared.length > 0 && (
          <p className="rp-behind">
            <Num><b>{fmtCount(behind)}</b></Num> of <Num>{fmtCount(compared.length)}</Num>{' '}
            {compared.length === 1 ? noun.one : noun.many}
            <br />below national
          </p>
        )}
      </header>
      <div className="rp-rank-controls">
        <SegmentedControl
          options={data.breakdowns.map((key) => ({ key, label: BREAKDOWNS[key].label }))}
          value={breakdown}
          onChange={onBreakdown}
          label="Breakdown"
        />
        {compares && (
          <span className="rp-rank-key">
            <span className="rp-rank-key-tick" aria-hidden="true" />
            National <Num>{fmtRate(national)}</Num>
          </span>
        )}
      </div>
      <p className="rp-rank-totals" data-testid="rp-rank-totals">
        <span><Num>{fmtCount(data.totals[measure].count)}</Num> done</span>
        <span>
          <Num>{fmtCount(pendingOf(data.totals, data.totals.villages, measure))}</Num> pending
        </span>
      </p>
      <ol className="rp-rank-list" aria-label={`${info.label} by ${noun.one}`}>
        {compares && (
          <li className="rp-rank-row rp-rank-national">
            <span className="rp-rank-name">National average</span>
            <span />
            <span />
            <RankBar rate={national} reference={national} national
              label={`National average ${fmtRate(national)}`} />
            <Num className="rp-rank-rate">{fmtRate(national)}</Num>
            <span className="rp-gap" />
          </li>
        )}
        {compared.map((row, i) => {
          const gap = fmtGap(row.gap)
          // Red for the three furthest behind only (UEP-13 §3.9).
          const tone = gap.tone === 'worse' && i >= LOUD_BEHIND ? 'behind' : gap.tone
          return (
            <li key={row.name}>
              <Link to={gapsLink(breakdown, row)} className="rp-rank-row"
                title={`Open ${row.name} in Lifecycle Gaps`}>
                <span className="rp-rank-name" dir="auto">{row.name}</span>
                <RankBar rate={row.rate} reference={national}
                  label={rankLabel(row.name, row.rate, national)} />
                <Figures row={row} measure={measure} />
                <Num className="rp-rank-rate">{fmtRate(row.rate)}</Num>
                {compares && <Num className={`rp-gap rp-gap-${tone}`}>{gap.text}</Num>}
              </Link>
            </li>
          )
        })}
        {low.map((row) => {
          const rate = row.measures[measure].rate
          const why = `Fewer than ${data.low_sample_threshold} DT-done villages, so not ranked against national`
          return (
            <li key={row.name}>
              <Link to={gapsLink(breakdown, row)} className="rp-rank-row rp-rank-low"
                title={`Open ${row.name} in Lifecycle Gaps`}>
                <span className="rp-rank-who">
                  <span className="rp-rank-name" dir="auto">{row.name}</span>
                  <span className="rp-rank-tag" title={why}>Small sample</span>
                </span>
                <RankBar rate={rate} reference={national}
                  label={rankLabel(row.name, rate, null)} />
                <Figures row={row} measure={measure} />
                <Num className="rp-rank-rate">{fmtRate(rate)}</Num>
                {compares && <span />}
              </Link>
            </li>
          )
        })}
      </ol>
    </>
  )
}

// The one number each report shows on the start page of Insights (UEP-93):
// where it comes from, and how it is read. The sums are the reports' own.
import { fmtCount } from '../../components/insights-kit/format'
import { totalsOf as budgetTotals, inT, viewOf } from '../../pages/budget/model'
import { cameName, totalsOf as testTotals } from '../../pages/drivetest/dashboard/model'
import { figuresOf, fmtShare, layerOf, rowsFor } from '../../pages/insights/map/coverageMap'
import { byPlace } from '../../pages/insights/ranking/model'
import { totalsOf as acceptanceTotals } from '../../pages/reports/accDashboard/model'

const whole = (n) => `${Math.round(n ?? 0)}%`

/** @type {Record<string, { path: string, params?: object, factOf: (data: any) => [value: string, note: string] }>} by the id of the page in appRegistry */
export const FACTS = {
  dashboards: {
    path: '/drive-test/dashboard',
    factOf: (data) => { const [, tested] = testTotals(data).lead; return [fmtCount(tested.value), `${whole(tested.percent)} of ${cameName(data).toLowerCase()}`] },
  },
  'acceptance-dashboard': {
    path: '/acceptance/dashboard',
    factOf: (data) => { const { accepted } = acceptanceTotals(data, 'village'); return [fmtCount(accepted.count.villages), `${accepted.percent}% of drive-tested`] },
  },
  status: {
    path: '/kpi/status',
    factOf: ({ chain }) => { const at = (key) => chain.find((step) => step.key === key).villages; return [fmtCount(at('assigned') - at('both_approved')), 'villages not done'] },
  },
  map: {
    path: '/gaps/map',
    factOf: (data) => {
      const low = rowsFor(data, layerOf('dt'), { state: 'done', form: 'pct' }).rows.filter(({ figures }) => !figures.few).sort((a, b) => a.rate - b.rate)[0]
      return low ? [fmtShare(low.rate), `lowest, ${low.name}`] : [fmtShare(figuresOf(data.total, 'dt').rate), 'drive-tested']
    },
  },
  activity: { path: '/kpi/daybook/summary', params: { period: 'day' }, factOf: ({ totals }) => [fmtCount(totals.dt), 'drive-tested today'] },
  ranking: {
    path: '/kpi/ranking/grade', params: { work: 'dt', span: 'all' },
    factOf: ({ groups }) => { const [first] = byPlace(groups.contractor, 'grade'); return first?.grade ? [first.grade, `first, ${first.name}`] : ['–', 'no grade yet'] },
  },
  gaps: { path: '/gaps/overview', params: { lens: 'province' }, factOf: ({ gaps }) => [fmtCount(gaps.pending_ict.count), 'pending ICT'] },
  budget: {
    path: '/budget', params: { price_date: 'onair', moved: 'new' },
    factOf: (data) => (data.ready ? [inT(budgetTotals(viewOf(data)).lead[1].value), 'trillion rial used'] : ['–', 'no files yet']),
  },
}

import { useEffect, useMemo, useRef } from 'react'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE, can } from '../../../lib/access'
import { PERIODS, filterName, isFiltered, lensesFor, listParams, periodParams, readView, writeView } from '../../../pages/insights/activity/model'
import { useActivityFeed } from '../../../pages/insights/activity/useActivityFeed'
import { Stepper, Words } from '../../kit/Controls'
import Symbol from '../../kit/Symbol'
import { useSearch } from '../../shell/history'
import { useRefresh } from '../../shell/refresh'
import { Loaded } from '../../shell/States'
import { useRead } from '../../shell/useRead'
import Report from '../shared/Report'
import { FeedPage, TotalsPage, WhoPage } from './ActivityPages'

/** The computer's address of this report, with the open page beside it. */
function useView(own) {
  const [params, write] = useSearch(), view = useMemo(() => readView(params, own), [params, own])
  const change = (next, { page, push = false } = {}) => {
    const address = writeView({ ...view, ...next }, own), open = page ?? params.get('page')
    if (open) address.set('page', open)
    write(address, { push })
  }
  return { view, change }
}

function PeriodTools({ view, period, onChange }) {
  const go = (day) => day && (() => onChange({ from: day === period.today ? null : day }))
  return (
    <>
      <div className="pn-tools">
        <Words label="Period" options={PERIODS} value={view.period} onChange={(value) => onChange({ period: value })} />
        {period && !period.current && <button type="button" className="pn-toggle" onClick={() => onChange({ from: null })}>Today</button>}
      </div>
      <Stepper label={period?.label ?? ' '} names={[`Previous ${view.period}`, `Next ${view.period}`]} onBack={go(period?.prev)} onNext={go(period?.next)} />
    </>
  )
}

/** Activity on a phone: who did what on a day, in a week or in a month. A
 * number opens the list of what it counts. */
export default function ActivityReport() {
  const { user } = useAuth(), own = user.role?.name === 'Contractor', { view, change } = useView(own)
  const asked = periodParams(view), read = useRead('/kpi/daybook/summary', { ...asked, lens: view.lens }), { data } = read
  const feed = useActivityFeed(listParams(view), Boolean(data?.period.current))
  const refreshList = useRef(null)
  refreshList.current = feed.refresh
  useRefresh(refreshList.current)
  // The list reads again with the figures, so it never says more than they do.
  const readAt = useRef(data)
  useEffect(() => {
    if (readAt.current && readAt.current !== data) refreshList.current()
    readAt.current = data
  }, [data])

  const openList = (type, member = null) => change({ type, member }, { page: 'list', push: true })
  const page = (key, label, draw) => ({ key, label, draw: () => <Loaded read={read}>{draw}</Loaded> })
  const chip = data && isFiltered(view) ? filterName(view, data.rows) : ''
  const listFile = can(user, FEATURE.EXPORTS) && { title: 'Activity list', note: [chip, data?.period.label].filter(Boolean).join(', '), name: 'UEP-Activity.xlsx', path: '/kpi/daybook/feed.xlsx', params: listParams(view) }
  const pages = [
    page('totals', 'Totals', () => <TotalsPage totals={data.totals} period={data.period} onOpen={openList} />),
    page('who', own ? 'Provinces' : 'Who', () => <WhoPage data={data} lenses={lensesFor(own)} lens={view.lens} onLens={(lens) => change({ lens, type: null, member: null })} onOpen={openList} />),
    page('list', 'List', () => (
      <FeedPage feed={feed} view={view} file={listFile} onNews={read.reload}
        chip={chip && <button type="button" className="pn-chip" aria-label={`${chip}. Show everything`} onClick={() => change({ type: null, member: null })}><span dir="auto">{chip}</span><Symbol name="close" size={14} /></button>} />
    )),
  ]
  return (
    <Report title="Activity" pages={pages} switcher={<PeriodTools view={view} period={data?.period} onChange={(next) => change(next)} />}
      file={{ title: 'Activity', note: `${data?.period.label ?? ''}, totals, who did what, and the list`, name: 'UEP-Activity.xlsx', path: '/kpi/daybook/export.xlsx', params: asked }} />
  )
}

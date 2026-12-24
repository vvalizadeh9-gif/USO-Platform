import { useMemo } from 'react'
import { useAuth } from '../../context/AuthContext'
import { FEATURE, can, landingFor } from '../../lib/access'
import { formatNumber } from '../../lib/numbers'
import { STATUSES, allTickets, clock, shortDate, statusParts } from '../../pages/home/homeLogic'
import { useHomeData } from '../../shell/HomeData'
import { useSearch } from '../shell/history'
import { useRefresh } from '../shell/refresh'
import Screen from '../shell/Screen'
import { Empty, Loaded } from '../shell/States'
import HomeHead from './HomeHead'
import QueueList from './QueueList'
import RegionHome from './RegionHome'
import StepCard from './StepCard'
import { stepsOf } from './steps'

const noteOf = (data) => {
  const day = shortDate(data?.cpm_imported_at)
  return data && [data.scope_label, day ? `CPM of ${day}` : `updated ${clock(new Date(data.generated_at))}`].filter(Boolean).join(', ')
}

/** Late, due soon, on time, and no date when there is some; one keeps only
 * its part of the cards. */
function When({ totals, filter, onFilter }) {
  const parts = statusParts(totals)
  return (
    <div className="pn-when" style={{ '--cells': parts.length }} role="group" aria-label="Show only">
      {parts.map(({ key, label, count }) => (
        <button key={key} type="button" className={key === 'late' && count > 0 ? 'is-late' : undefined} aria-pressed={filter === key}
          onClick={() => onFilter(filter === key ? null : key)}>
          <b>{formatNumber(count)}</b> {label}
        </button>
      ))}
    </div>
  )
}

function Sums({ totals }) {
  const { todo, waiting, done_this_week: done } = totals
  return <p className="pn-hint pn-count">{[`${formatNumber(todo)} to do`, `${formatNumber(waiting)} with others`, done != null && `${formatNumber(done)} done this week`].filter(Boolean).join(', ')}</p>
}

function Work({ data, filter, onFilter, onOpen }) {
  const steps = stepsOf(data)
  return (
    <div className="pn-fit">
      <When totals={data.totals} filter={filter} onFilter={onFilter} />
      <Sums totals={data.totals} />
      {!steps.length && <section className="pn-card pn-grow is-middle"><Empty title="You're all caught up">New work will appear here.</Empty></section>}
      {steps.map((step) => <StepCard key={step.key} step={step} filter={filter} onOpen={onOpen} />)}
    </div>
  )
}

/** The person's work by step; every number opens its list. */
function WorkHome() {
  const { user } = useAuth(), { data, error, reload } = useHomeData()
  const [params, write] = useSearch()
  const filter = STATUSES.find(({ key }) => key === params.get('show'))?.key ?? null
  useRefresh(reload)
  const queues = useMemo(() => allTickets(data).filter((t) => t.holder === 'self' && t.count > 0).map((t) => t.queue_key), [data])
  const file = can(user, FEATURE.EXPORTS) && queues.length > 0 ? {
    title: 'To do', note: `${formatNumber(data.totals.todo)} items, a sheet for each list`, name: 'UEP_Summary.xlsx',
    path: '/me/home/export.xlsx', params: { panel: 'summary', title: 'To do', queues: queues.join(',') },
  } : undefined
  const open = (ticket) => write(new URLSearchParams({ list: ticket.queue_key, ...(filter && { status: filter }) }), { push: true })
  return (
    <Screen title="Home" head={<HomeHead note={noteOf(data)} file={file} />}>
      <Loaded read={{ data, error, reload }} shape="home">
        {(home) => <Work data={home} filter={filter} onFilter={(show) => write(show ? `show=${show}` : '')} onOpen={open} />}
      </Loaded>
    </Screen>
  )
}

export default function HomePage() {
  const { user } = useAuth(), { data } = useHomeData(), [params] = useSearch()
  if (landingFor(user) === 'region') return <RegionHome />
  const key = params.get('list')
  if (!key) return <WorkHome />
  return <QueueList key={key} queueKey={key} ticket={allTickets(data).find((ticket) => ticket.queue_key === key)} />
}

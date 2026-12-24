import { useAuth } from '../../context/AuthContext'
import { FEATURE, can, isOffered } from '../../lib/access'
import { formatNumber } from '../../lib/numbers'
import { provinceName } from '../../lib/provinceNames'
import { NO_GROUP, STATUSES, unitFor } from '../../pages/home/homeLogic'
import { Pick } from '../kit/Controls'
import { BarHead } from '../kit/Heads'
import ExportButton from '../lists/ExportButton'
import List, { Search } from '../lists/List'
import { usePages } from '../lists/usePages'
import { changed, useGoBack, useSearch } from '../shell/history'
import Screen from '../shell/Screen'
import { statusIn } from './steps'

const GROUPS = [{ value: 'none', label: 'As a list' }, { value: 'province', label: 'By province' }, { value: 'contractor', label: 'By contractor' }]
const MARK = { late: 'bad', due_soon: 'wait', on_time: 'good', no_date: 'none' }
const nothing = () => {}

const day = (value) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(value))
/** How long it has waited, against its limit. */
function ageOf({ status, age_days: age, sla_days: limit, due_at: due }) {
  if (status === 'no_date') return 'No date'
  if (age != null) return limit == null ? `${formatNumber(age)} ${unitFor(age, 'days')}` : `${formatNumber(age)} of ${formatNumber(limit)} ${unitFor(limit, 'days')}`
  return due ? `Due ${day(due)}` : ''
}

/** @returns {import('../lists/List').RowView} */
function rowOf(item, group, isContractor, canOpen) {
  const holder = isContractor && item.holder_name === item.contractor ? null : item.holder_name
  const name = item.village_name !== item.label ? item.village_name : null
  return {
    key: item.id, title: [item.label, name].filter(Boolean).join(' '), mark: MARK[item.status], isLate: item.status === 'late',
    note: [item.village_name && item.site_id, provinceName(item.province), item.villages != null && `${formatNumber(item.villages)} ${unitFor(item.villages, 'villages')}`].filter(Boolean).join(', '),
    end: ageOf(item), endNote: holder,
    to: canOpen && item.url?.startsWith('/explorer/') ? item.url : undefined,
    group: group === 'none' ? undefined : item[group] || NO_GROUP[group],
  }
}

/** All, then each status that has something, with its count. */
function statusOptions(counts = {}) {
  const all = Object.values(counts).reduce((sum, n) => sum + n, 0)
  const some = STATUSES.filter(({ key }) => counts[key]).map(({ key, label }) => ({ value: key, label: `${label} ${formatNumber(counts[key])}` }))
  return [{ value: 'all', label: `All ${formatNumber(all)}` }, ...some]
}
/** The status of the address stays in the list even when nothing has it. */
const withPicked = (options, status) => (options.some(({ value }) => value === status)
  ? options : [...options, { value: status, label: `${STATUSES.find(({ key }) => key === status).label} 0` }])

/** One queue of Home, the same list and the same file as on the computer.
 * @param {{ queueKey: string, ticket?: object }} props */
export default function QueueList({ queueKey, ticket }) {
  const { user } = useAuth(), [params, write] = useSearch(), back = useGoBack('/home')
  const isContractor = user.role?.name === 'Contractor'
  const status = statusIn(params) ?? 'all', q = params.get('q') ?? ''
  const group = isContractor ? 'none' : GROUPS.find(({ value }) => value === params.get('group'))?.value ?? 'none'
  const asked = { status, q, group }
  const list = usePages({ path: `/me/queues/${queueKey}/items`, params: asked, rowsOf: (data) => data.items })
  const set = (changes) => write(changed(params, changes))
  const title = ticket?.short_label ?? list.data?.label ?? 'List'
  const heads = new Map(list.data?.groups.map((entry) => [entry.key, entry]))
  const heading = (key) => {
    const { count, late } = heads.get(key) ?? {}
    return <>{provinceName(key) || key}{count != null && <small>{formatNumber(count)}{late ? `, ${formatNumber(late)} late` : ''}</small>}</>
  }
  const unit = list.data?.unit ?? 'items'
  const file = { title, note: `${formatNumber(list.total)} ${unitFor(list.total, unit)}, the same columns as on the computer`, name: 'UEP_List.xlsx', path: `/me/queues/${queueKey}/export.xlsx`, params: asked }
  return (
    <Screen isDeep title={title} head={<BarHead title={title} onBack={back} />}
      foot={can(user, FEATURE.EXPORTS) && list.total > 0 && <ExportButton file={file} count={list.total} unit={unit} />}>
      <div className="pn-pads"><Search value={q} onChange={(text) => set({ q: text })} label="Find in this list" placeholder={isContractor ? 'Find a site or village' : 'Site, village or contractor'} /></div>
      <div className="pn-tools pn-pads">
        <Pick label="Status" value={status} options={withPicked(statusOptions(list.data?.counts_by_status), status)} onChange={(value) => set({ status: value === 'all' ? null : value })} />
        {!isContractor && <Pick label="Group" value={group} options={GROUPS} onChange={(value) => set({ group: value === 'none' ? null : value })} />}
      </div>
      <p className="pn-pads pn-lead" role="status">{list.data ? `${formatNumber(list.total)} ${unitFor(list.total, unit)}` : ' '}</p>
      <List list={list} label={title} headingOf={group === 'none' ? nothing : heading}
        rowOf={(item) => rowOf(item, group, isContractor, isOffered(user, FEATURE.EXPLORER))} />
    </Screen>
  )
}

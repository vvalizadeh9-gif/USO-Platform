import { useEffect, useMemo, useRef } from 'react'
import { onForget } from '../../api/heldAnswers'
import { useAuth } from '../../context/AuthContext'
import { FEATURE, can } from '../../lib/access'
import { siteRecordPath } from '../../lib/explorerLinks'
import { provinceName } from '../../lib/provinceNames'
import { lateText, plural, stageName } from '../../pages/explorer/explorerModel'
import { apiParams, countText, filterFieldsFor, forgetList, isFiltered, listParams, listSearch, readListState, rememberList, typeLabel } from '../../pages/explorer/listModel'
import useSiteList from '../../pages/explorer/useSiteList'
import { Pick } from '../kit/Controls'
import { BandHead } from '../kit/Heads'
import ExportButton from '../lists/ExportButton'
import Filters, { ActiveFilters, FilterButton } from '../lists/Filters'
import List, { Search } from '../lists/List'
import { useSearch } from '../shell/history'
import { useRefresh } from '../shell/refresh'
import Screen from '../shell/Screen'
import { useRead } from '../shell/useRead'

onForget(forgetList)

const SORTS = [
  { value: 'site asc', label: 'By site' }, { value: 'province asc', label: 'By province' }, { value: 'villages desc', label: 'Most villages first' },
  { value: 'tech asc', label: 'By technology' }, { value: 'dt_contractor asc', label: 'By DT contractor' },
  { value: 'stage asc', label: 'By stage, first to last' }, { value: 'stage desc', label: 'By stage, last to first' },
]

/** The filters of the computer's list, then late and the order.
 * @returns {import('../lists/Filters').Field[]} */
function fieldsOf(state, options, isContractor) {
  const filters = filterFieldsFor(isContractor).map(({ key, label, all, choices }) => (
    { key, label, value: state.filters[key] ?? '', options: [{ value: '', label: all }, ...choices(options)] }))
  const sorts = SORTS.filter(({ value }) => !(isContractor && value.startsWith('dt_contractor')))
  const sort = `${state.sort} ${state.dir}`
  return [
    ...filters,
    { key: 'late', label: 'Late', value: state.filters.late ?? '', options: [{ value: '', label: 'Late or not' }, { value: 'true', label: 'Only late' }] },
    { key: 'sort', label: 'Order', value: sort, normal: 'site asc', options: sorts.some(({ value }) => value === sort) ? sorts : [...sorts, { value: sort, label: 'As in the link' }] },
  ]
}

/** The state of the list after a few choices. */
function withChanges(state, { sort: order, ...changes }) {
  const [sort, dir] = (order ?? `${state.sort} ${state.dir}`).split(' ')
  const filters = Object.fromEntries(Object.entries({ ...state.filters, ...changes }).filter(([, value]) => value))
  return { ...state, sort, dir, filters }
}

const markOf = (site) => (site.stage === 'done' ? 'good' : site.stage_late ? 'bad' : ['sent_to_ict', 'acceptance'].includes(site.stage) ? 'wait' : 'none')
/** @returns {import('../lists/List').RowView} */
function rowOf(site) {
  const found = site.village_match
  const facts = [provinceName(site.province), site.hadaf_villages > 0 && plural(site.hadaf_villages, 'village'), site.requested_technology.join(' ')]
  return {
    key: site.id, title: site.site_code, mark: markOf(site), to: siteRecordPath(site.id, found?.code),
    note: found ? `${found.name} ${found.code ?? ''}${found.more ? `, and ${found.more} more` : ''}` : [typeLabel(site.type) === 'Add tech' && 'Add tech', ...facts].filter(Boolean).join(', '),
    end: site.stage ? stageName(site.stage) : '',
    endNote: site.stage_late ? lateText(site.stage_late_days) : site.stage_days == null ? '' : plural(site.stage_days, 'day'), isLate: site.stage_late,
  }
}

/** The list hook of the computer as the phone's lists read it. */
function useSites(state) {
  const search = listSearch(state), list = useSiteList(state, search)
  const last = useRef(null)
  last.current = { search, list }
  useRefresh(list.retry)
  useEffect(() => () => {
    const { search: at, list: l } = last.current
    if (l.status === 'ready') rememberList(at, { items: l.items, total: l.total, nextCursor: l.nextCursor, scrollTop: 0 })
  }, [])
  return {
    data: list.items.length || list.status === 'ready' ? list : null, rows: list.items, total: list.total ?? 0,
    loading: list.status === 'loading' || list.more, error: list.error && list.status === 'error' ? list.error : list.moreError ? true : null,
    more: list.moreError || list.status === 'ready' ? list.loadMore : list.retry, reload: list.retry,
  }
}

/** Explorer on a phone: every site the person may see, to look one up. */
export default function ExplorerPage() {
  const { user } = useAuth(), isContractor = user.role?.name === 'Contractor'
  const [params, write] = useSearch()
  const state = useMemo(() => readListState(params), [params])
  const list = useSites(state), options = useRead('/explorer/sites/filters').data
  const all = useRead('/explorer/sites', { limit: 1 }, isFiltered(state)).data
  const fields = fieldsOf(state, options, isContractor)
  const apply = (next) => write(new URLSearchParams(listParams(next)))
  const change = (changes) => apply(withChanges(state, changes))
  const [stage, province] = ['stage', 'province'].map((key) => fields.find((field) => field.key === key))
  const count = list.data && countText(list.total, all?.total, isFiltered(state))
  const file = { title: 'Sites', note: `${count}, the same columns as on the computer`, name: 'explorer_sites.xlsx', path: '/explorer/sites/export', params: apiParams(state) }
  const head = (
    <BandHead title="Explorer" buttons={<FilterButton fields={fields} />}>
      <Search value={state.q} onChange={(q) => apply({ ...state, q })} label="Search sites" placeholder="Site, village or province" isFirst={params.has('find')} />
    </BandHead>
  )
  return (
    <Screen title="Explorer" head={head} foot={can(user, FEATURE.EXPORTS) && list.total > 0 && <ExportButton file={file} count={list.total} unit="sites" />}>
      <div className="pn-tools pn-pads is-first">
        {[stage, province].map((field) => <Pick key={field.key} label={field.label} value={field.value} options={field.options} onChange={(value) => change({ [field.key]: value })} />)}
        <button type="button" className="pn-toggle" aria-pressed={state.filters.late === 'true'} onClick={() => change({ late: state.filters.late ? '' : 'true' })}>Late</button>
      </div>
      <ActiveFilters fields={fields.filter(({ key }) => !['stage', 'province', 'late'].includes(key))} onChange={change} />
      <p className="pn-pads pn-lead" role="status">{count ?? ' '}</p>
      <List list={list} label="Sites" rowOf={rowOf} empty="Check the code, or clear a filter." />
      <Filters fields={fields} onChange={change} />
    </Screen>
  )
}

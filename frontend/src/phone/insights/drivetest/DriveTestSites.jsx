import { useAuth } from '../../../context/AuthContext'
import { FEATURE, can } from '../../../lib/access'
import { siteRecordPath } from '../../../lib/explorerLinks'
import { count } from '../../../pages/drivetest/format'
import { chipsOf, selectsOf, useNames } from '../../../pages/drivetest/siteFilters'
import { FIGURE_FILTERS, cellText, columnsFor, figuresFor, filtersFor } from '../../../pages/drivetest/siteListModel'
import { useSiteQuery } from '../../../pages/drivetest/useSiteQuery'
import { BarHead } from '../../kit/Heads'
import ExportButton from '../../lists/ExportButton'
import Filters, { ActiveFilters, FilterButton } from '../../lists/Filters'
import List from '../../lists/List'
import { usePages } from '../../lists/usePages'
import { changed, useGoBack, useSearch } from '../../shell/history'
import Screen from '../../shell/Screen'

const MARK = { done: 'good', delivered: 'good', assigned_done: 'good', problematic: 'bad', ongoing: 'wait' }
/** The columns a row shows elsewhere: its first line and its end. */
const FIRST = new Set(['villages'])

/** The filters the computer has for this figure, and what each may be. */
function fieldsOf({ bucket, query, names, data, isContractor }) {
  const figures = Object.entries(figuresFor(isContractor)).map(([value, label]) => ({ value, label }))
  return [
    { key: 'bucket', label: 'Figure', value: bucket, normal: bucket, options: figures },
    ...selectsOf({ bucket, isContractor, names, data }).map(([key, label, all, options]) => ({ key, label, value: query[key] ?? '', options: [{ value: '', label: all }, ...options] })),
    filtersFor(bucket).includes('overdue') && { key: 'overdue', label: 'Late', value: query.overdue ?? '', options: [{ value: '', label: 'Late or not' }, { value: 'true', label: 'Late only' }] },
  ].filter(Boolean)
}

/** The columns of the computer's list, the days at the end of the row.
 * @returns {import('../../lists/List').RowView} */
function rowOf(site, bucket, isContractor) {
  const columns = columnsFor(bucket, isContractor).filter(({ key }) => !FIRST.has(key)).map((column) => ({ column, text: cellText(column, site) })).filter(({ text }) => text !== '—')
  const [last] = columns.filter(({ column }) => column.days).slice(-1)
  const rest = columns.filter((one) => one !== last).map(({ column, text }) => (['province', 'contractor', 'current_stage', 'problem_categories'].includes(column.key) ? text : `${column.label} ${text}`))
  return {
    key: site.work_item_id, title: [site.site_code, cellText({ key: 'villages' }, site)].filter((text) => text && text !== '—').join(' '), note: rest.join(' · '),
    mark: MARK[bucket] ?? 'none', end: last?.text, endNote: last?.column.label, isLate: Boolean(last?.column.bad), to: siteRecordPath(site.work_item_id),
  }
}

/** The sites behind one number of Drive test, with the filters of the computer's list. */
export default function DriveTestSites() {
  const { user } = useAuth(), isContractor = user.role?.name === 'Contractor'
  const { bucket, query } = useSiteQuery(), [params, write] = useSearch(), back = useGoBack('/reports/drive-test')
  const list = usePages({ path: '/drive-test/sites', params: query, by: 'offset' }), names = useNames(isContractor)
  const fields = fieldsOf({ bucket, query, names, data: list.data, isContractor })
  const change = (changes) => {
    const gone = changes.bucket ? FIGURE_FILTERS.filter((key) => !filtersFor(changes.bucket).includes(key)) : []
    write(changed(params, { ...changes, ...Object.fromEntries(gone.map((key) => [key, null])) }))
  }
  const title = figuresFor(isContractor)[bucket] ?? 'Sites', size = `${count(list.total)} ${list.total === 1 ? 'site' : 'sites'}`
  const chips = chipsOf(list.data?.filters_applied ?? query).map(({ label }) => label)
  const file = { title, note: `${size}, the same columns as on the computer`, name: `drive-test-${bucket}.xlsx`, path: '/drive-test/sites/export', params: query }
  return (
    <Screen isDeep title={title} head={<BarHead title={title} onBack={back}><FilterButton fields={fields} /></BarHead>}
      foot={can(user, FEATURE.EXPORTS) && list.total > 0 && <ExportButton file={file} count={list.total} unit="sites" />}>
      <ActiveFilters fields={fields} onChange={change} />
      <p className="pn-pads pn-lead" role="status">{list.data ? [size, ...chips].join(', ') : ' '}</p>
      <List list={list} label={title} rowOf={(site) => rowOf(site, bucket, isContractor)} />
      <Filters fields={fields} onChange={change} />
    </Screen>
  )
}

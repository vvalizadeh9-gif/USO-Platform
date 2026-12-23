import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../../api/client'
import Glyph from '../../components/insights-kit/Glyph'
import InsightsPage from '../../components/insights-kit/InsightsPage'
import SelectField from '../../components/insights-kit/SelectField'
import { useFileExport } from '../../components/insights-kit/useFileExport'
import SortList from '../../components/work-kit/SortList'
import WorkBones from '../../components/work-kit/WorkBones'
import WorkCard, { EmptyNote } from '../../components/work-kit/WorkCard'
import { useAuth } from '../../context/AuthContext'
import { siteRecordPath } from '../../lib/explorerLinks'
import { provinceName } from '../../lib/provinceNames'
import { SHAMSI_MONTHS_EN } from '../../lib/shamsi'
import { SiteCell } from '../dtapp/cells'
import { SitePanelProvider } from '../dtapp/SitePanel'
import { PAGE_SIZE, UNATTRIBUTED } from './constants'
import { count } from './format'
import { FIGURES, ageName, cellText, columnsFor, filtersFor, isOwnFigure } from './siteListModel'
import { useSiteQuery } from './useSiteQuery'
import '../../styles/work-kit.css'
import '../../styles/dt-app.css'
import '../../styles/site-list.css'

const NONE = []
const DASHBOARD = { to: '/reports/drive-test', label: 'Back to the Drive test dashboard' }
const REFUSED = 'Could not load these sites. Please try again.'

/** The rows of `query`, the last answer staying on screen while the next loads. */
function useSites(query, offset) {
  const [state, setState] = useState({ data: null, error: null })
  useEffect(() => {
    let live = true
    api.get('/drive-test/sites', { params: { ...query, limit: PAGE_SIZE, offset } })
      .then((r) => live && setState({ data: r.data, error: null }))
      .catch((err) => {
        const detail = err.response?.data?.detail
        if (live) setState({ data: null, error: typeof detail === 'string' ? detail : REFUSED })
      })
    return () => { live = false }
  }, [query, offset])
  return state
}

/** The names behind the ids. A contractor is never given the other companies. */
function useNames(isContractor) {
  const [names, setNames] = useState({ provinces: NONE, categories: NONE, contractors: NONE })
  useEffect(() => {
    const read = (key, path) => api.get(path).then((r) => setNames((old) => ({ ...old, [key]: r.data }))).catch(() => {})
    read('provinces', '/reference/provinces')
    read('categories', '/reference/problem-categories')
    if (!isContractor) read('contractors', '/reference/contractors')
  }, [isContractor])
  return names
}

/** The filters as [name, label, "all" word, options], in the order they are shown. */
function selectsOf({ bucket, isContractor, names, data }) {
  const keyed = (list) => (list ?? NONE).map(({ key, label }) => ({ value: key, label }))
  const own = filtersFor(bucket)
  return [
    ['province_id', 'Province', 'All provinces', names.provinces.map((p) => ({ value: String(p.id), label: provinceName(p.name) })).sort((a, b) => a.label.localeCompare(b.label))],
    !isContractor && ['contractor_id', 'Contractor', 'All contractors', [{ value: UNATTRIBUTED, label: 'No contractor' }, ...names.contractors.map((c) => ({ value: String(c.id), label: c.name }))]],
    ['category', 'Category', 'All categories', [...names.categories.map((c) => c.name), 'Uncategorized'].map((name) => ({ value: name, label: name }))],
    ['age_band', ageName(bucket), 'All times', keyed(data?.age_bands)],
    ['stage', 'Stage', 'All stages', keyed(data?.ongoing_stages)],
  ].filter((select) => select && own.includes(select[0]))
}

/** What a link brought that no field shows: a month, a fix owner. */
function chipsOf({ year, month, owner_role_id: owner }) {
  return [
    month && year && { names: ['month', 'year'], label: `${SHAMSI_MONTHS_EN[month - 1]} ${year}` },
    owner && { names: ['owner_role_id'], label: 'One fix owner' },
  ].filter(Boolean)
}

/**
 * The sites behind one number of the Drive test dashboard: as many as the
 * number that was clicked. The filters are in the address.
 */
export default function SiteList() {
  const { user } = useAuth()
  const isContractor = user?.role?.name === 'Contractor'
  const { bucket, query, offset, setFilter, setBucket, setOffset, clear } = useSiteQuery()
  const { data, error } = useSites(query, offset)
  const names = useNames(isContractor)
  const file = useFileExport()
  const rows = data?.rows ?? NONE
  const applied = data?.filters_applied ?? query
  const isNarrow = Object.keys(query).some((name) => name !== 'bucket' && name !== 'sort')

  const columns = useMemo(() => [
    { key: 'site_code', label: 'Site', className: 'sl-c-site', cell: (row) => <SiteCell site={row} /> },
    ...columnsFor(bucket).map((column) => ({
      ...column,
      label: column.hint ? <span title={column.hint}>{column.label}</span> : column.label,
      className: `sl-c-${column.key}${column.days || column.number ? ' is-number' : ''}`,
      cell: (row) => <Cell column={column} row={row} />,
    })),
    { key: 'open', label: <span className="sr-only">Open</span>, sortable: false, className: 'sl-c-open', cell: (row) => (
      <Link to={siteRecordPath(row.work_item_id)} className="sl-open" aria-label={`Open site ${row.site_code || row.work_item_id} in Explorer`} title="Open in Explorer"><Glyph name="chevron" size={18} /></Link>
    ) },
  ], [bucket])
  const sorted = query.sort ?? ''
  const sort = { key: sorted.replace(/^-/, ''), dir: sorted.startsWith('-') ? -1 : 1 }
  const onSort = useCallback((key) => setFilter('sort', sorted === key ? `-${key}` : key), [sorted, setFilter])

  return (
    <SitePanelProvider>
      <InsightsPage title={data ? `${count(data.total)} ${data.total === 1 ? 'site' : 'sites'}` : 'Sites'} className={`dta-page sl-page${filtersFor(bucket).length > 3 ? ' is-full' : ''}`} back={DASHBOARD}
        onExport={() => file.save('/drive-test/sites/export', query, `drive-test-${bucket}.xlsx`)} exporting={file.busy} exportOff={!rows.length}
        switcher={(
          <SelectField label="Figure" value={bucket} changed options={Object.entries(FIGURES).filter(([key]) => isContractor || !isOwnFigure(key)).map(([value, label]) => ({ value, label }))} onChange={setBucket} />
        )}
        filters={(
          <>
            {chipsOf(applied).map((chip) => <span key={chip.label} className="sl-chip">{chip.label}</span>)}
            {filtersFor(bucket).includes('overdue') && (
              <button type="button" className="dta-late" aria-pressed={query.overdue === 'true'} onClick={() => setFilter('overdue', query.overdue ? '' : 'true')}>Late only</button>
            )}
            {selectsOf({ bucket, isContractor, names, data }).map(([name, label, all, options]) => (
              <SelectField key={name} label={label} grow value={query[name] ?? ''} changed={Boolean(query[name])} options={[{ value: '', label: all }, ...options]} onChange={(value) => setFilter(name, value)} />
            ))}
            {isNarrow && <button type="button" className="ik-clear" aria-label="Clear all filters" title="Clear all filters" onClick={clear}><Glyph name="close" /></button>}
          </>
        )}>
        {error && <div className="ik-card ik-failed" role="alert"><Glyph name="warning" size={28} /><b>Could not show these sites</b><span>{error}</span></div>}
        {!error && !data && <WorkBones />}
        {data && (
          <WorkCard label="Sites" className="sl-card" foot={<Pager offset={offset} shown={rows.length} total={data.total} onOffset={setOffset} />}>
            {rows.length
              ? <SortList label="Sites" rows={rows} rowKey={(row) => row.work_item_id} columns={columns} sort={sort} onSort={onSort} />
              : <EmptyNote title="No sites match these filters">Clear a filter, or choose another number.</EmptyNote>}
          </WorkCard>
        )}
      </InsightsPage>
    </SitePanelProvider>
  )
}

function Cell({ column, row }) {
  const text = cellText(column, row)
  if (text === '—') return <span className="dta-quiet" title={column.none}>—</span>
  return <span className={column.bad ? 'is-bad' : undefined} title={text}>{column.fa ? <bdi lang="fa">{text}</bdi> : text}</span>
}

function Pager({ offset, shown, total, onOffset }) {
  const step = (glyph, label, to, off) => <button type="button" className="ik-round" aria-label={label} title={label} disabled={off} onClick={() => onOffset(to)}><Glyph name={glyph} size={18} /></button>
  return (
    <>
      <p>{shown ? `${count(offset + 1)} to ${count(offset + shown)} of ${count(total)}` : 'No sites'}</p>
      {total > PAGE_SIZE && step('left', 'Previous page', offset - PAGE_SIZE, offset === 0)}
      {total > PAGE_SIZE && step('right', 'Next page', offset + PAGE_SIZE, offset + shown >= total)}
    </>
  )
}

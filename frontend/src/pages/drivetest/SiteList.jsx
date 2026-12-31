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
import { SiteCell } from '../dtapp/cells'
import { SitePanelProvider } from '../dtapp/SitePanel'
import { PAGE_SIZE } from './constants'
import { count } from './format'
import { cellText, columnsFor, figuresFor, filtersFor } from './siteListModel'
import { chipsOf, selectsOf, useNames } from './siteFilters'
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

/**
 * The sites behind one number of the Drive test dashboard: as many as the
 * number that was clicked. The filters are in the address.
 */
export default function SiteList() {
  const { user } = useAuth()
  const isContractor = user?.role?.name === 'Contractor'
  const { find, onFind, bucket, query, offset, setFilter, setBucket, setOffset, clear } = useSiteQuery()
  const { data, error } = useSites(query, offset)
  const names = useNames(isContractor)
  const file = useFileExport()
  const rows = data?.rows ?? NONE
  const applied = data?.filters_applied ?? query
  const isNarrow = Object.keys(query).some((name) => name !== 'bucket' && name !== 'sort')

  const columns = useMemo(() => [
    { key: 'site_code', label: 'Site', className: 'sl-c-site', cell: (row) => <SiteCell site={row} /> },
    ...columnsFor(bucket, isContractor).map((column) => ({
      ...column,
      label: column.hint ? <span title={column.hint}>{column.label}</span> : column.label,
      className: `sl-c-${column.key}${column.days || column.number ? ' is-number' : ''}`,
      cell: (row) => <Cell column={column} row={row} />,
    })),
    { key: 'open', label: <span className="sr-only">Open</span>, sortable: false, className: 'sl-c-open', cell: (row) => (
      <Link to={siteRecordPath(row.work_item_id)} className="sl-open" aria-label={`Open site ${row.site_code || row.work_item_id} in Explorer`} title="Open in Explorer"><Glyph name="chevron" size={18} /></Link>
    ) },
  ], [bucket, isContractor])
  const sorted = query.sort ?? ''
  const sort = { key: sorted.replace(/^-/, ''), dir: sorted.startsWith('-') ? -1 : 1 }
  const onSort = useCallback((key) => setFilter('sort', sorted === key ? `-${key}` : key), [sorted, setFilter])

  return (
    <SitePanelProvider>
      <InsightsPage title={data ? `${count(data.total)} ${data.total === 1 ? 'site' : 'sites'}` : 'Sites'} className={`dta-page sl-page${filtersFor(bucket).length > 3 ? ' is-full' : ''}`} back={DASHBOARD}
        find={{ hint: 'Find a site or village in this list', value: find, onChange: onFind }}
        onExport={() => file.save('/drive-test/sites/export', query, `drive-test-${bucket}.xlsx`)} exporting={file.busy} exportOff={!rows.length}
        switcher={(
          <SelectField label="Figure" value={bucket} changed options={Object.entries(figuresFor(isContractor)).map(([value, label]) => ({ value, label }))} onChange={setBucket} />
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

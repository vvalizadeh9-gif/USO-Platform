import { useEffect, useState } from 'react'
import api from '../../api/client'
import { pressSort } from '../../components/work-kit/listSort'
import { stepNow } from '../../components/work-kit/siteStory'
import SortList from '../../components/work-kit/SortList'
import WorkCard from '../../components/work-kit/WorkCard'
import { CardBody, SiteHead } from './CardParts'
import { PROVINCE_COLUMN, siteColumn } from './cells'
import DtAppPage, { NothingHere } from './DtAppPage'
import ListHead from './ListHead'
import SiteHistory from './SiteHistory'
import { useExport } from './useExport'
import { useLoad } from './useLoad'
import { plural, shortDay } from './words'
import { provinceName } from '../../lib/provinceNames'

const PAGE = 200
const MOST = 500
const TYPING_MS = 250
const keyOf = (site) => site.work_item_id
const DESC = ['rejected', 'changed']

const COLUMNS = [
  siteColumn(), PROVINCE_COLUMN,
  { key: 'rejected', label: 'Rejected', className: 'dta-c-times', cell: (site) => (site.rejected ? <b className="dta-bad">{plural(site.rejected, 'time')}</b> : <span className="dta-quiet">Never</span>) },
  { key: 'now', label: 'Now', sortable: false, cell: (site) => <span title={stepNow(site)}>{stepNow(site)}</span> },
  { key: 'changed', label: 'Changed', className: 'dta-c-date', cell: (site) => shortDay(site.changed_at) },
]

function useSettled(value) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), TYPING_MS)
    return () => clearTimeout(timer)
  }, [value])
  return settled
}

/** Every page of the list asked for so far, in one answer. */
async function readSites({ limit, ...params }) {
  const starts = Array.from({ length: Math.ceil(limit / MOST) }, (_, i) => i * MOST)
  const pages = await Promise.all(starts.map((offset) => (
    api.get('/hc/sites/history', { params: { ...params, offset, limit: Math.min(MOST, limit - offset) } }).then((r) => r.data)
  )))
  return { ...pages[0], rows: pages.flatMap((page) => page.rows) }
}

/** Every site, the last changed first, and the whole story of the open one
 * (UEP-83). The country is long, so the server finds, sorts and counts, and
 * more rows come as the list is scrolled. */
export default function SitesHistory({ views, find: firstFind = '' }) {
  const [find, setFind] = useState(firstFind)
  const [rejected, setRejected] = useState(false)
  const [sort, setSort] = useState({ key: 'changed', dir: -1 })
  const [limit, setLimit] = useState(PAGE)
  const [openId, setOpenId] = useState(null)
  const q = useSettled(find).trim()
  const params = { q: q || undefined, rejected: rejected || undefined, sort: sort.key, dir: sort.dir < 0 ? 'desc' : 'asc', limit }
  const list = useLoad(() => readSites(params), JSON.stringify(params), { keep: true })
  const { onExport, exporting } = useExport(() => ({ url: '/drive-test/lists/history/export.xlsx', params: { q: params.q, rejected: params.rejected }, name: 'site-history.xlsx' }))
  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const site = rows.find((row) => row.work_item_id === openId) ?? rows[0]
  const isFiltered = Boolean(find || rejected)

  return (
    <DtAppPage title="History" views={views} load={list} onExport={onExport} exporting={exporting} exportOff={!rows.length}
      flag={{ count: list.data?.rejected_total ?? 0, words: 'were rejected', on: rejected, onToggle: () => setRejected(!rejected) }}
      filters={{ find, onFind: setFind, changed: isFiltered, onClear: () => { setFind(''); setRejected(false) } }}>
      {!rows.length && !isFiltered ? <NothingHere title="No history">Sites appear here from the day they go on air.</NothingHere> : (
        <div className="wk-work">
          <WorkCard label="Every site" head={<ListHead />}>
            <SortList label="Every site" rows={rows} rowKey={keyOf} columns={COLUMNS} sort={sort} onSort={(key) => setSort(pressSort(sort, key, DESC))}
              empty="No sites match these filters." chosen={site?.work_item_id} onChoose={(row) => setOpenId(row.work_item_id)}
              onNearEnd={() => { if (rows.length < total && limit <= rows.length) setLimit(limit + PAGE) }} />
          </WorkCard>
          {site && (
            <WorkCard label={`History of ${site.site_code}`} className="dta-act is-tall" head={<SiteHead site={site}><span className="is-end dta-quiet">{provinceName(site.province)}</span></SiteHead>}>
              <CardBody label="What happened"><SiteHistory workItemId={site.work_item_id} /></CardBody>
            </WorkCard>
          )}
        </div>
      )}
    </DtAppPage>
  )
}

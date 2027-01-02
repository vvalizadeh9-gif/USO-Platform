import { useMemo } from 'react'
import api from '../../api/client'
import { formatNumber } from '../../lib/numbers'
import SortList from '../../components/work-kit/SortList'
import WorkCard from '../../components/work-kit/WorkCard'
import { useAuth } from '../../context/AuthContext'
import { BASE_VALUES, Chip, Fa, PROVINCE_COLUMN, siteColumn } from './cells'
import { mayAssign } from './assignProcess'
import { Note } from './CardParts'
import DtAppPage, { NothingHere } from './DtAppPage'
import ListHead from './ListHead'
import { useDecisions } from './useDecisions'
import { useExport } from './useExport'
import { BY_PROVINCE, useListView } from './useListView'
import { useLoad } from './useLoad'
import { plural, shortDay } from './words'

const TITLE = 'Repeat drive tests'
const NO_ROWS = []
const keyOf = (row) => row.id
const poOf = (row) => (row.po === 'new' ? 'New PO' : 'No new PO')
const stateOf = (row) => (row.is_open ? 'Open' : 'Tested')
const contractorOf = (row) => row.contractor ?? ''
const SELECTS = [
  { key: 'state', label: 'Second test', all: 'All second tests', of: stateOf },
  { key: 'po', label: 'PO', all: 'All POs', of: poOf },
  { key: 'contractor', label: 'Contractor', all: 'All contractors', of: contractorOf }, BY_PROVINCE,
]
const VALUES = {
  ...BASE_VALUES, villages: (r) => r.added.length, added: (r) => r.added.length, contractor: contractorOf, first: (r) => r.first_test_on ?? '',
  second: (r) => r.second_test_on ?? '9999', po: poOf, why: (r) => r.reason,
}
const FIRST_SORT = { key: 'second', dir: -1 }
const DESC = ['villages', 'added', 'first', 'second']
const nameOf = (village) => village.name || village.code

const COLUMNS = [
  siteColumn(), PROVINCE_COLUMN,
  { key: 'villages', label: 'Villages', className: 'dta-c-villages', cell: (row) => `${row.villages_before} to ${row.villages_after}` },
  { key: 'added', label: 'Added by CPM', cell: (row) => <span title={row.added.map(nameOf).join(', ')}><Fa>{row.added.map(nameOf).join('، ')}</Fa></span> },
  { key: 'contractor', label: 'Contractor', cell: (row) => (row.contractor ? <Fa>{row.contractor}</Fa> : <span className="dta-quiet">Not assigned</span>) },
  { key: 'first', label: 'First test', className: 'dta-c-date', cell: (row) => shortDay(row.first_test_on) },
  { key: 'second', label: 'Second test', className: 'dta-c-date', cell: (row) => (row.is_open ? <Chip>Open</Chip> : shortDay(row.second_test_on)) },
  { key: 'po', label: 'PO', className: 'fx-c-due', cell: (row) => <Chip tone={row.po === 'new' ? 'good' : ''}>{poOf(row)}</Chip> },
  { key: 'why', label: 'Why', cell: (row) => <span title={row.reason}>{row.reason}</span> },
]

const TILES = [['tested', 'Sites in total drive tests'], ['twice', 'Of them tested twice, counted once'], ['open', 'Second test still open'], ['new_po', 'With a new PO']]

/** Finished sites that CPM added villages to: a second drive test for those
 * villages only. The site is counted once, and this page says which were
 * tested twice and why (UEP-130). */
export default function RepeatTestsPage({ find }) {
  const { user } = useAuth()
  const list = useLoad(() => api.get('/assignments/drive-tests/repeat').then((r) => r.data), 'repeat', { memo: 'dt:repeat' })
  const rows = list.data?.rows ?? NO_ROWS
  const table = useListView(rows, { selects: SELECTS, values: VALUES, desc: DESC, sort: FIRST_SORT, find })
  const decisions = useDecisions(list.reload)
  const { onExport, exporting } = useExport(() => ({ url: '/drive-test/lists/repeat/export.xlsx', name: 'repeat-drive-tests.xlsx' }))
  const missed = list.data?.missed ?? 0
  const tiles = useMemo(() => TILES.map(([key, label]) => [label, list.data?.totals[key] ?? 0]), [list.data])
  const sendMissed = () => decisions.decide({
    call: async () => {
      const { data } = await api.post('/assignments/drive-tests/repeat/missed')
      return { text: `${plural(data.sites, 'site')} sent to the drive test assignment` }
    },
  })

  return (
    <DtAppPage title={TITLE} filters={table.filters} load={list} message={decisions.message} onExport={onExport} exporting={exporting} exportOff={!rows.length}>
      <div className="fx-stack">
        <dl className="fx-tiles">{tiles.map(([label, count]) => <div key={label} className="ik-card"><dd>{formatNumber(count)}</dd><dt>{label}</dt></div>)}</dl>
        {missed > 0 && (
          <Note icon="warning" title={`${plural(missed, 'finished site has', 'finished sites have')} villages that were never drive tested`}>
            <span>CPM added them after the first test, and UEP left them out because they were Aghmari before.</span>
            {mayAssign(user, 'dt') && <button type="button" className="ik-main-button" disabled={decisions.busy} onClick={sendMissed}>Send {plural(missed, 'site')} to assignment</button>}
          </Note>
        )}
        {rows.length === 0 ? <NothingHere title="No repeat drive tests" /> : (
          <div className="wk-work dta-one">
            <WorkCard label={TITLE} head={<ListHead />}>
              <SortList label={TITLE} rows={table.shown} rowKey={keyOf} columns={COLUMNS} sort={table.sort} onSort={table.onSort} empty="No sites match these filters." />
            </WorkCard>
          </div>
        )}
      </div>
    </DtAppPage>
  )
}

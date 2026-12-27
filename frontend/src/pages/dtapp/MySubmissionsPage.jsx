import { useMemo, useState } from 'react'
import { fetchMine } from './submissions/api'
import { gregorianText } from '../../components/DateText'
import CountUp from '../../components/work-kit/CountUp'
import SortList from '../../components/work-kit/SortList'
import SplitBar from '../../components/work-kit/SplitBar'
import WorkCard from '../../components/work-kit/WorkCard'
import { CardBody, SiteHead } from './CardParts'
import { BASE_VALUES, Fa, Facts, Outcome, PROVINCE_COLUMN, VILLAGES_COLUMN, siteColumn } from './cells'
import DtAppPage, { NothingHere } from './DtAppPage'
import ListHead from './ListHead'
import { dueWords } from './submissions/format'
import { BY_PROVINCE, useListView } from './useListView'
import { useLoad } from './useLoad'
import { plural } from './words'
import { provinceName } from '../../lib/provinceNames'
import { shamsiDay } from '../../lib/shamsi'

const OPTIONS = [{ value: 'all', label: 'All' }, { value: 'no', label: 'Not submitted' }, { value: 'yes', label: 'Submitted' }]
const isWhole = (site) => site.submitted === site.total
const IN_VIEW = { all: () => true, no: (site) => !isWhole(site), yes: isWhole }
const SELECTS = [BY_PROVINCE]
const NO_ROWS = []
const keyOf = (site) => site.work_item_id

/** The last batch any of the site's villages went in. */
const batchOf = (site) => site.villages.filter((v) => v.batch_number != null).sort((a, b) => b.batch_number - a.batch_number)[0] ?? null
const VALUES = { ...BASE_VALUES, sub: (site) => site.submitted / Math.max(1, site.total), letter: (site) => batchOf(site)?.batch_number ?? 0 }
const FIRST_SORT = { key: 'sub', dir: 1 }

function SubmittedMark({ site }) {
  if (isWhole(site)) return <Outcome good>Submitted</Outcome>
  return <span className="dta-outcome"><b>{site.submitted ? `${site.submitted} of ${site.total} submitted` : 'Not submitted'}</b></span>
}

const COLUMNS = [
  siteColumn(), VILLAGES_COLUMN, PROVINCE_COLUMN,
  { key: 'sub', label: 'Submission', className: 'dta-c-team', cell: (site) => <SubmittedMark site={site} /> },
  { key: 'letter', label: 'Letter', cell: (site) => { const batch = batchOf(site); return batch ? `#${batch.batch_number}, ${shamsiDay(batch.letter_date)}` : '' } },
]

function Tally({ sites }) {
  const yes = sites.filter(isWhole).length
  const no = sites.length - yes
  return (
    <header className="dta-tally">
      <p><b><CountUp value={sites.length} /></b> {sites.length === 1 ? 'site' : 'sites'} in the list</p>
      <SplitBar parts={[{ tone: 'good', count: yes }, { tone: 'start', count: no }]} />
      <span className="dta-legend"><span><i className="is-good" /><CountUp value={yes} /> submitted</span><span><i className="is-start" /><CountUp value={no} /> not submitted</span></span>
    </header>
  )
}

function SubmissionCard({ site, nextIn }) {
  const batch = batchOf(site)
  const facts = [['Drive-tested', gregorianText(site.dt_date)], ['Province', provinceName(site.province)]]
  if (batch) facts.push(['Batch', `#${batch.batch_number}`], ['Letter date', shamsiDay(batch.letter_date)])
  return (
    <WorkCard label={`Submission of ${site.site_code}`} className="dta-act is-tall" head={<SiteHead site={site} history />}
      foot={<p>{isWhole(site) ? 'Sent to ICT. Nothing for you to do.' : `${nextIn == null ? '' : `The next batch is ${dueWords(nextIn)}. `}Nothing for you to do.`}</p>}>
      <CardBody label="Villages">
        <Facts facts={facts} />
        <ul className="dta-reports">
          {site.villages.map((v) => (
            <li key={v.id}>
              <span className="dta-two"><b><Fa>{v.name}</Fa></b><small>Village {v.code}</small></span>
              {v.state === 'submitted' ? <Outcome good>Submitted</Outcome> : <span className="dta-quiet">Not submitted</span>}
            </li>
          ))}
        </ul>
      </CardBody>
    </WorkCard>
  )
}

/** The contractor's own submissions, read only: which of their tested sites
 * went to ICT, when, and which did not yet (UEP-83).
 * @param {{ view: 'all' | 'no' | 'yes', onView: Function, find?: string }} props */
export default function MySubmissionsPage({ view, onView, find }) {
  const list = useLoad(fetchMine, 'mine', { memo: 'dt:my-submissions' })
  const all = list.data?.sites ?? NO_ROWS
  const rows = useMemo(() => all.filter(IN_VIEW[view]), [all, view])
  const table = useListView(rows, { selects: SELECTS, values: VALUES, desc: ['letter', 'villages'], sort: FIRST_SORT, find })
  const [openId, setOpenId] = useState(null)
  const site = table.shown.find((row) => row.work_item_id === openId) ?? table.shown[0] ?? null
  return (
    <DtAppPage title="Submissions" views={{ value: view, onChange: onView, options: OPTIONS }} filters={table.filters} load={list}>
      {all.length === 0 ? <NothingHere title="Nothing in the submission list">Your sites appear here when their drive test is confirmed.</NothingHere> : (
        <div className="wk-work">
          <WorkCard label="Your sites in the submission list" head={<><ListHead /><Tally sites={all} /></>}>
            <SortList label="Your sites in the submission list" rows={table.shown} rowKey={keyOf} columns={COLUMNS} sort={table.sort} onSort={table.onSort}
              empty={`No sites match. ${plural(all.length, 'site')} in all.`} chosen={site?.work_item_id} onChoose={(row) => setOpenId(row.work_item_id)} />
          </WorkCard>
          {site && <SubmissionCard key={site.work_item_id} site={site} nextIn={list.data.next_batch_in} />}
        </div>
      )}
    </DtAppPage>
  )
}

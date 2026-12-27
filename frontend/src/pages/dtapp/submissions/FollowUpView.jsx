import { shamsiDay } from '../../../lib/shamsi'
import { useMemo, useState } from 'react'
import { TextArea } from '../../../components/work-kit/Field'
import SortList from '../../../components/work-kit/SortList'
import WorkCard from '../../../components/work-kit/WorkCard'
import { CardButtons } from '../CardParts'
import { Fa, siteColumn } from '../cells'
import { NothingHere } from '../DtAppPage'
import { useExport } from '../useExport'
import { BY_PROVINCE, useListView } from '../useListView'
import { useLoad } from '../useLoad'
import { useTicks } from '../useTicks'
import { plural } from '../words'
import * as api from './api'
import { ShareButton } from './SharePanel'
import SubmissionsView from './SubmissionsView'
import ListHead from '../ListHead'
import { useSubmissions, useViewReload } from './submissionsContext'
import { BatchLink, VILLAGE_COLUMN, VILLAGE_ID_COLUMN, VILLAGE_VALUES, withVillage } from './VillageCells'

const NO_ROWS = []
const NOTE_MAX = 500
const isRaised = (row) => (row.raised_at ? 'Raised' : 'Not raised')
const SELECTS = [{ key: 'raised', label: 'With ICT', all: 'Raised or not', of: isRaised }, BY_PROVINCE]
const VALUES = { ...VILLAGE_VALUES, batch: (row) => row.batch_number ?? 0, waiting: (row) => row.waiting_days, raised: (row) => row.raised_at || '' }
const DESC = ['waiting', 'batch']
const FIRST_SORT = { key: 'waiting', dir: -1 }
const keyOf = (row) => row.item_id
const COLUMNS = [
  siteColumn(), VILLAGE_ID_COLUMN, VILLAGE_COLUMN,
  { key: 'batch', label: 'Batch', className: 'dta-c-no', cell: (row) => <BatchLink number={row.batch_number} /> },
  { key: 'waiting', label: 'Waiting', className: 'dta-c-day', cell: (row) => <b className="dta-bad">{row.waiting_days} d</b> },
  { key: 'raised', label: 'With ICT', cell: (row) => (row.raised_at ? <span title={row.raised_note || undefined}>Raised {shamsiDay(row.raised_at)}{row.raised_note && <>, <Fa>{row.raised_note}</Fa></>}</span> : <span className="dta-quiet">Not raised</span>) },
]

/** What to do with the ticked villages: tell ICT, or send them again. */
function FollowCard({ ticked, days, asOf, busy, onRaise, onResend, onClear }) {
  const { canAct } = useSubmissions()
  const [note, setNote] = useState('')
  const n = ticked.length
  const raise = async () => { if (await onRaise(note.trim())) setNote('') }
  return (
    <WorkCard label="Follow up with ICT" className="dta-act"
      head={<header className="dta-head"><h2>Follow up with ICT</h2><span className="is-end"><ShareButton villageIds={ticked.map((row) => row.village_id)} from="not in Mojri yet" /></span></header>}
      foot={canAct && (
        <>
          <p className="dta-foot-line">{n ? <><b>{plural(n, 'village')}</b><button type="button" className="wk-link" onClick={onClear}>Clear</button></> : 'Tick villages in the list'}</p>
          <CardButtons back={{ label: 'Send again', disabled: !n || busy, onClick: onResend }} main={{ label: 'Mark raised', disabled: !n, busy, onClick: raise }} />
        </>
      )}>
      <div className="dta-fill">
        <p className="dta-quiet">
          Sent more than {days} days ago and still not in Mojri. A village leaves this list when Mojri shows it.{asOf && ` The Mojri file is from ${shamsiDay(asOf)}.`}
        </p>
        {canAct && <TextArea label="Note for ICT" note="optional" rows={3} maxLength={NOTE_MAX} value={note} onChange={setNote} />}
      </div>
    </WorkCard>
  )
}

/** Follow up: villages ICT got long ago that Mojri still does not show
 * (UEP-83). There is no "resolve": Mojri shows them, or they are sent again. */
export default function FollowUpView({ find }) {
  const { summary, decisions } = useSubmissions()
  const { mojri } = summary
  const list = useLoad(() => api.fetchFollowUp().then((d) => withVillage(d.rows)), 'follow-up', { memo: 'dt:follow-up' })
  useViewReload(list.reload)
  const rows = list.data ?? NO_ROWS
  const table = useListView(rows, { selects: SELECTS, values: VALUES, desc: DESC, sort: FIRST_SORT, find })
  const { ticks, ticked, clear, toggle, toggleAll } = useTicks(rows, keyOf)
  const itemIds = useMemo(() => ticked.map(keyOf), [ticked])
  const { onExport, exporting } = useExport(() => ({ url: '/submissions/follow-up/excel', name: 'follow_up.xlsx' }))

  const raise = async (note) => {
    const done = await decisions.decide({
      call: async () => {
        await api.markRaised(itemIds, note)
        return { text: `${plural(itemIds.length, 'village')} marked as raised with ICT` }
      },
    })
    if (done) clear()
    return done
  }
  const resend = () => decisions.decide({
    keys: itemIds,
    way: 'back',
    call: async () => {
      await api.sendAgain(itemIds)
      return { text: `${plural(itemIds.length, 'village')} ready to submit again` }
    },
  })

  return (
    <SubmissionsView filters={table.filters} load={list} onExport={onExport} exporting={exporting} exportOff={!rows.length}>
      {rows.length === 0 ? <NothingHere title="Nothing to follow up">Every batch older than {mojri.follow_up_days} days is in Mojri.</NothingHere> : (
        <div className="wk-work">
          <WorkCard label="To follow up" head={<ListHead />}>
            <SortList label={`Sent, not in Mojri after ${mojri.follow_up_days} days`} rows={table.shown} rowKey={keyOf} columns={COLUMNS} sort={table.sort} onSort={table.onSort}
              leaving={decisions.leaving} empty="No villages match these filters." ticks={ticks} onTick={toggle} onTickAll={() => toggleAll(table.shown)}
              tickName={(row) => `village ${row.village_code}`} onChoose={toggle} />
          </WorkCard>
          <FollowCard ticked={ticked} days={mojri.follow_up_days} asOf={mojri.as_of} busy={decisions.busy} onRaise={raise} onResend={resend} onClear={clear} />
        </div>
      )}
    </SubmissionsView>
  )
}

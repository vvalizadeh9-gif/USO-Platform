import { useMemo, useRef, useState } from 'react'
import api from '../../api/client'
import Glyph from '../../components/insights-kit/Glyph'
import SortList from '../../components/work-kit/SortList'
import WorkCard from '../../components/work-kit/WorkCard'
import useDebounced from '../../lib/useDebounced'
import { typeLabel } from '../explorer/listModel'
import { MAX_ASSIGN as MAX_LINES, PROCESS } from './assignProcess'
import { BASE_VALUES, Outcome, PROVINCE_COLUMN, SiteCell } from './cells'
import ContractorCard from './ContractorCard'
import DtAppPage from './DtAppPage'
import ListHead from './ListHead'
import { linesOf } from './siteLines'
import { useDecisions } from './useDecisions'
import { useListView } from './useListView'
import { useLoad } from './useLoad'
import { useSla } from './useSla'
import { plural } from './words'

const READ_AFTER_MS = 300
const NO_ROWS = []
const NOTHING = { rows: NO_ROWS }
const FIRST_SORT = { key: 'answer', dir: 1 }
const PASTE_WORDS = { title: 'Assign to', does: 'Assign', idle: 'Paste sites in the box' }
const isReady = (row) => row.state === 'ready'
const isStuck = (row) => !isReady(row)
/** The same site further down the list: not shown, and it leaves with the first one. */
const isRepeat = (row) => row.state === 'repeated'
const keyOf = (row) => row.text
/** The site ID and the type of a line that is not in UEP, as they were typed. */
const typed = (row) => { const [code, ...type] = row.text.split('-'); return { code, type: type.join('-') } }
const Refused = ({ reason }) => <span className="dta-outcome is-bad" title={reason}><Glyph name="close" size={18} /><span className="sr-only">No:</span><span className="dta-why">{reason}</span></span>
const VALUES = { ...BASE_VALUES, site: (row) => row.site_code || row.text, type: (row) => typeLabel(row.site_type) || '', answer: (row) => (isReady(row) ? 1 : 0) }
const COLUMNS = [
  { key: 'site', label: 'Site', className: 'dta-c-code', cell: (row) => (row.work_item_id ? <SiteCell site={row} /> : <b>{typed(row).code}</b>) },
  { key: 'type', label: 'Site type', className: 'dta-c-con', cell: (row) => typeLabel(row.site_type) ?? <span className="dta-quiet">{typed(row).type}</span> },
  PROVINCE_COLUMN,
  { key: 'answer', label: 'Can be assigned', cell: (row) => (isReady(row) ? <Outcome good>Yes</Outcome> : <Refused reason={row.reason} />) },
]

/** What was typed stays while the person looks at another view. */
const drafts = { hc: '', dt: '' }

function useDraft(process) {
  const [text, setText] = useState(drafts[process])
  const write = (next) => { drafts[process] = next; setText(next) }
  return [text, write]
}

/** The box: one site on each line. */
function SitesBox({ text, count, onText }) {
  return (
    <div className="wk-field dta-paste-box">
      <label htmlFor="paste-sites">Site ID-Site type <small>one on each line</small></label>
      <textarea id="paste-sites" value={text} onChange={(e) => onText(e.target.value)} spellCheck={false} autoComplete="off"
        placeholder={'S1300-New site\nS1301-Upgrade\nS1302-New site'} aria-describedby="paste-sites-note" />
      <p id="paste-sites-note" className={count > MAX_LINES ? 'is-bad' : undefined}>
        {count > MAX_LINES ? `The first ${MAX_LINES} are read. Assign these, then the rest.` : 'You can copy two columns from Excel.'}
      </p>
    </div>
  )
}

/** Assign many sites from a pasted list: every line is checked at once, and
 * the ones that can be assigned go to one contractor (UEP-114).
 * @param {{ process: 'hc' | 'dt', views?: object }} props */
export default function PasteSitesPage({ process, views }) {
  const config = PROCESS[process]
  const sla = useSla()
  const [text, setText] = useDraft(process)
  const lines = useMemo(() => linesOf(text), [text])
  const asked = useDebounced(lines.slice(0, MAX_LINES).join('\n'), READ_AFTER_MS)
  const answer = useLoad(() => (asked ? api.post('/assignments/check', { process, lines: asked.split('\n') }).then((r) => r.data) : Promise.resolve(NOTHING)), asked, { keep: true })
  const loads = useLoad(config.loads, process, { memo: `dt:assign-loads:${process}` })
  const read = useMemo(() => {
    const inBox = new Set(lines)
    return (answer.data ?? NOTHING).rows.filter((row) => inBox.has(row.text))
  }, [answer.data, lines])
  const rows = useMemo(() => read.filter((row) => !isRepeat(row)), [read])
  const ready = useMemo(() => rows.filter(isReady), [rows])
  const view = useListView(rows, { values: VALUES, sort: FIRST_SORT, isLate: isStuck })

  // After an assignment only what was not assigned stays in the box; Undo puts the rest back.
  const next = useRef(null)
  const sent = useRef(null)
  const refresh = () => {
    if (next.current) { setText(next.current.left); sent.current = next.current.gone; next.current = null }
    else if (sent.current) { setText([sent.current, drafts[process]].filter(Boolean).join('\n')); sent.current = null }
    return Promise.all([answer.reload(), loads.reload()])
  }
  const { busy, leaving, message, decide } = useDecisions(refresh)
  const assign = (contractor) => decide({
    keys: ready.map(keyOf),
    call: async () => {
      sent.current = null
      const undoUrl = await config.send(ready.map((row) => row.work_item_id), contractor)
      const gone = new Set(ready.map(keyOf))
      const repeats = new Set(read.filter(isRepeat).map(keyOf))
      next.current = { left: lines.filter((line) => !gone.has(line) && !repeats.has(line)).join('\n'), gone: [...gone].join('\n') }
      return { text: `${plural(ready.length, 'site')} assigned to ${contractor.name}`, undoUrl }
    },
  })

  return (
    <DtAppPage title={config.title} views={{ ...views, value: '' }} load={loads} message={message}
      flag={{ count: view.lateCount, words: 'cannot be assigned', on: view.late, onToggle: view.toggleLate }}>
      <div className="wk-work">
        <WorkCard label="Paste a list" className="dta-paste-card" head={<ListHead><button type="button" className="ik-second-button dta-paste-in" onClick={() => views.onChange('')}>Back to the list</button></ListHead>}>
          <div className="dta-paste">
            <SitesBox text={text} count={lines.length} onText={setText} />
            {rows.length ? (
              <SortList label="Sites of the list" rows={view.shown} rowKey={keyOf} columns={COLUMNS} sort={view.sort} onSort={view.onSort} leaving={leaving} empty="Every site can be assigned." />
            ) : (
              <p className="dta-paste-none" role="status">
                {answer.error ? 'The list could not be checked. Change it to try again.' : <><b>Paste your sites</b>Each one is checked here before you assign it.</>}
              </p>
            )}
          </div>
        </WorkCard>
        <ContractorCard sites={ready} contractors={loads.data ?? NO_ROWS} dueDays={sla[config.dueIn]} busy={busy} onAssign={assign} onClear={() => setText('')} words={PASTE_WORDS} />
      </div>
    </DtAppPage>
  )
}

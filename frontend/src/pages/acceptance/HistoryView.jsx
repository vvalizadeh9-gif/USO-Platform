import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import { InsightsFailed } from '../../components/insights-kit/PageStates'
import NumberStrip from '../../components/work-kit/NumberStrip'
import SortList from '../../components/work-kit/SortList'
import WorkBones from '../../components/work-kit/WorkBones'
import WorkCard, { EmptyNote } from '../../components/work-kit/WorkCard'
import { pressSort, sortedBy } from '../../components/work-kit/listSort'
import { fetchFiling } from './api'
import { Fact, LetterNo, NameCell, SiteCell, StatusCell, TechCells, TwoLines, VillageHead } from './AcceptanceBits'
import LetterViewer from './LetterViewer'
import Story from './Story'
import { FILING_SORTS, FILING_STATUS, FROM_CPM, SOURCES, chainSteps, filedTechs, filingParts, letterOfFiling, monthName, monthOptions } from './historyModel'
import { useArrowKeys } from './useArrowKeys'
import { useDebounced } from './useDebounced'
import { useFilings } from './useFilings'
import { useLoad } from '../../components/useLoad'
import { shamsiDay } from '../../lib/shamsi'
import { nameOf, shortDay } from './words'
import { useAuth } from '../../context/AuthContext'
import CorrectForm from './CorrectForm'
import { CONTRACTOR_ROLE } from './reasonModel'
import { useReasonBook } from './useAcceptanceData'

/** Why it came back, else that it was corrected, else that the CPM file gave it. */
const statusNote = (row) => (row.status === 'returned' ? row.review_comment : (row.corrected && 'Corrected') || (row.source === FROM_CPM && SOURCES[FROM_CPM]) || '')

const columnsFor = (onOpen) => [
  { key: 'name', label: 'Village', cell: (row, chosen) => <NameCell row={row} chosen={chosen} onOpen={() => onOpen(row)} /> },
  { key: 'site', label: 'Site', className: 'av-c-site', cell: (row) => <SiteCell row={row} /> },
  { key: 'techs', label: 'Result', className: 'av-c-tech', sortable: false, cell: (row) => <TechCells techs={filedTechs(row.techs)} /> },
  { key: 'letter', label: 'Letter', className: 'av-c-letter', cell: (row) => <TwoLines small={shamsiDay(row.letter_date)}><LetterNo no={row.letter_no} /></TwoLines> },
  { key: 'filed', label: 'Filed', className: 'av-c-filed', cell: (row) => <TwoLines small={row.filed_by}>{shortDay(row.filed_at)}</TwoLines> },
  { key: 'status', label: 'Status', className: 'av-c-round', cell: (row) => <StatusCell {...FILING_STATUS[row.status]} note={statusNote(row)} /> },
]

function FilingList({ list, rows, month, status, query, chosen, onOpen, onStatus, sort, onSort, onClear }) {
  const columns = useMemo(() => columnsFor(onOpen), [onOpen])
  const parts = filingParts(list.counts)
  const total = parts.reduce((sum, part) => sum + part.count, 0)
  const narrowed = Boolean(query || status)
  return (
    <WorkCard label="Filings" head={(
      <NumberStrip label="Show filings" total={total} parts={parts} value={status} onChange={onStatus} />
    )}>
      {rows.length ? (
        <SortList label="Filings" rows={rows} rowKey={(row) => row.submission_id} columns={columns} sort={sort} onSort={onSort}
          chosen={chosen} onChoose={onOpen} onNearEnd={list.more} />
      ) : (
        <EmptyNote icon={<Glyph name={narrowed ? 'search' : 'history'} size={28} />} title={narrowed ? 'No filing matches' : `No filings in ${monthName(month)}`}>
          {narrowed && <button type="button" className="ik-second-button" onClick={onClear}>Show all</button>}
        </EmptyNote>
      )}
    </WorkCard>
  )
}

/** One result: what the letter said, and all that the CPM files and UEP say of
 * its village. The PM and the
 * province's coordinator can correct a confirmed one; a contractor asks the PM
 * by email. */
function FilingCard({ row, book, correcting, onCorrect, onLetter, letterRef, ...form }) {
  const id = row?.submission_id
  const isContractor = useAuth().user?.role?.name === CONTRACTOR_ROLE
  const read = useCallback(() => fetchFiling(id), [id])
  const { data: filing, error, reload } = useLoad(id ? read : null)
  if (!row) return <WorkCard label="Filing"><div className="wk-empty">No filing chosen</div></WorkCard>
  const status = FILING_STATUS[row.status]
  if (correcting && filing) {
    return (
      <WorkCard labelledBy="av-filing" head={<VillageHead id="av-filing" row={row} />}>
        <CorrectForm filing={filing} book={book} onCancel={() => onCorrect(false)} {...form} />
      </WorkCard>
    )
  }
  return (
    <WorkCard labelledBy="av-filing" head={<VillageHead id="av-filing" row={row} />}>
      <div className="wk-body" tabIndex={0} role="region" aria-label="Filing">
        <dl className="av-facts">
          <Fact name="Status"><span className="wk-state"><i className={`wk-key is-${status.tone}`} />{status.name}</span></Fact>
          <Fact name="Result"><TechCells techs={filedTechs(row.techs)} /></Fact>
          {filing?.why && <Fact name="Why rejected">{filing.why.reason}</Fact>}
          {filing?.why && <Fact name="Owner">{filing.why.owner}</Fact>}
          <Fact name="From">{SOURCES[row.source] ?? SOURCES.uep}</Fact>
          <Fact name="Letter"><LetterNo no={row.letter_no} /></Fact>
          <Fact name="Letter date">{shamsiDay(row.letter_date)}</Fact>
          {filing?.comment && <Fact name="Comment"><span dir="auto">{filing.comment}</span></Fact>}
        </dl>
        {error && <div className="av-problem" role="alert"><span>{error}</span><button type="button" className="wk-link" onClick={reload}>Try again</button></div>}
        {filing && (filing.evidence.length > 0 || filing.can_correct) && <div className="av-do">
          {filing.evidence.length > 0 && <button type="button" ref={letterRef} className="ik-second-button av-open-letter" onClick={() => onLetter(filing)}><Glyph name="file" size={18} />Open the letter</button>}
          {filing.can_correct && <button type="button" ref={form.correctRef} className="ik-second-button av-open-letter" onClick={() => onCorrect(true)}><Glyph name="edit" size={18} />Correct this result</button>}
        </div>}
        {isContractor && row.status === 'confirmed' && <p className="av-quiet">Only MTN can change this result. If it is wrong, email your PM.</p>}
        {filing && <><h3>CPM and UEP history</h3><Story steps={chainSteps(filing.chain)} /></>}
      </div>
    </WorkCard>
  )
}

/** Every result of a month at the left, from the CPM files and from UEP, one of them at the right. Its letter
 * opens over the list. */
export default function HistoryView({ authority, url, title, query, onQuery, onDirty, leave, say }) {
  const book = useReasonBook(authority)
  const month = url.get('month') || monthOptions(new Date(), 1)[0].value
  const status = url.get('status')
  const list = useFilings({ authority, month, status, q: useDebounced(query) })
  const [sort, setSort] = useState({ key: '', dir: 1 })
  const [letterOf, setLetterOf] = useState(null)
  const letterRef = useRef(null)
  const rows = useMemo(() => sortedBy(list.rows ?? [], sort, FILING_SORTS), [list.rows, sort])
  // A filing that is being corrected stays open, also when a filter hides it.
  const [held, setHeld] = useState(null)
  const [edition, setEdition] = useState(0)
  const correctRef = useRef(null)
  const row = held ?? rows.find((r) => r.submission_id === Number(url.get('filing'))) ?? rows[0] ?? null

  const { set } = url
  const release = useCallback(() => { setHeld(null); onDirty(false) }, [onDirty])
  const open = useCallback((next) => leave(() => { release(); setLetterOf(null); set({ filing: next.submission_id }) }), [leave, release, set])
  const correct = (on) => {
    if (on) { setLetterOf(null); setHeld(row); return }
    release()
    requestAnimationFrame(() => correctRef.current?.focus())
  }
  const onCorrected = async () => {
    set({ filing: row.submission_id })
    await list.reload()
    release()
    setEdition((n) => n + 1)
    say.good(`${nameOf(row)} is corrected`)
  }
  useArrowKeys((way) => { const next = rows[rows.indexOf(row) + way]; if (next) open(next) })
  useEffect(() => { setLetterOf(null) }, [month, status])

  if (!list.rows) return list.error ? <InsightsFailed what={title} onRetry={list.reload} /> : <WorkBones />
  const letter = letterOf && letterOf.submission_id === row?.submission_id ? letterOfFiling(letterOf) : null
  const closeLetter = () => { setLetterOf(null); letterRef.current?.focus() }
  return (
    <div className="wk-work av-history">
      {letter ? <LetterViewer letter={letter} code={row.village_code} onClose={closeLetter} /> : (
        <FilingList list={list} rows={rows} month={month} status={status} query={query} chosen={row?.submission_id ?? null} onOpen={open}
          sort={sort} onSort={(key) => setSort((old) => pressSort(old, key, ['filed']))}
          onStatus={(key) => set({ status: key, filing: '' })}
          onClear={() => { onQuery(''); set({ status: '' }) }} />
      )}
      <FilingCard key={`${row?.submission_id}:${edition}`} row={row} book={book} correcting={Boolean(held)} onCorrect={correct} correctRef={correctRef}
        onLetter={setLetterOf} letterRef={letterRef} onDirty={onDirty} onSaved={onCorrected} onFailed={say.bad} />
    </div>
  )
}

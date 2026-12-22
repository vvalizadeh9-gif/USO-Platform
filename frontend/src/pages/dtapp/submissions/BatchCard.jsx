import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AskDialog from '../../../components/work-kit/AskDialog'
import SortList from '../../../components/work-kit/SortList'
import WorkCard from '../../../components/work-kit/WorkCard'
import { Chip, PROVINCE_COLUMN, siteColumn } from '../cells'
import { useListView } from '../useListView'
import { useTicks } from '../useTicks'
import { plural } from '../words'
import * as api from './api'
import BatchLetters from './BatchLetters'
import { MOJRI, mojriParts, shamsiDay } from './format'
import { canSend, newLetter } from './letter'
import LetterFields from './LetterFields'
import { ShareButton } from './SharePanel'
import { useSubmissions } from './submissionsContext'
import { StateMark, VILLAGE_COLUMN, VILLAGE_ID_COLUMN, VILLAGE_VALUES } from './VillageCells'

const keyOf = (row) => row.village_id
const VALUES = { ...VILLAGE_VALUES, state: (row) => MOJRI[row.mojri]?.label ?? '' }
const FIRST_SORT = { key: 'site', dir: 1 }
const BASE_COLUMNS = [siteColumn(), VILLAGE_ID_COLUMN, VILLAGE_COLUMN, PROVINCE_COLUMN]
const MOJRI_COLUMN = { key: 'state', label: 'Mojri', cell: (row) => <StateMark state={MOJRI[row.mojri]} /> }

/** The letter that sends a draft to ICT. */
function SendForm({ busy, onSend }) {
  const [letter, setLetter] = useState(newLetter)
  return (
    <form className="dta-letter" onSubmit={(e) => { e.preventDefault(); if (canSend(letter) && !busy) onSend(letter) }}>
      <LetterFields letter={letter} onChange={setLetter} />
      <button type="submit" className="ik-main-button" disabled={!canSend(letter) || busy} aria-busy={busy || undefined}>Mark as sent</button>
    </form>
  )
}

function CardHead({ batch, villageIds, isWhole, onCancel }) {
  const { openPanel, canAct, summary } = useSubmissions()
  const isDraft = batch.status === 'draft'
  const day = shamsiDay(batch.letters.mtn?.date)
  const parts = mojriParts(batch.mojri)
  return (
    <header className="dta-head">
      <div>
        <h2>Batch #{batch.number}</h2>
        <p>{plural(batch.villages_count, 'village')}, {plural(batch.sites_count, 'site')}{day && `, sent ${day}`}{batch.imported && ', imported'}</p>
      </div>
      {isDraft ? <Chip>Draft</Chip> : (
        <span className="dta-legend">{parts.map((part) => <span key={part.tone}><i className={`is-${part.tone}`} />{part.count} {part.words}</span>)}</span>
      )}
      <span className="dta-tools">
        <ShareButton villageIds={villageIds} batch={isWhole && !summary.scoped ? batch.number : undefined} from={`batch #${batch.number}`} counted />
        <button type="button" className="ik-second-button" onClick={() => openPanel({ kind: 'text', number: batch.number, text: batch.letter_text })}>Letter text</button>
        {isDraft && canAct && <button type="button" className="ik-second-button" onClick={onCancel}>Cancel draft</button>}
      </span>
    </header>
  )
}

/** One batch: its letters, its villages and what Mojri says; a draft has the
 * form that marks it as sent (UEP-83). Ticked villages are what Share takes,
 * all of them when none is ticked. */
export default function BatchCard({ batch, villages, onReload }) {
  const { decisions, canAct, openPanel } = useSubmissions()
  const { decide, busy, leaving } = decisions
  const navigate = useNavigate()
  const [cancelling, setCancelling] = useState(false)
  const table = useListView(villages, { values: VALUES, sort: FIRST_SORT })
  const { ticks, ticked, toggle, toggleAll } = useTicks(villages, keyOf)
  const isDraft = batch.status === 'draft'
  const shared = (ticked.length ? ticked : villages).map(keyOf)

  const columns = useMemo(() => {
    if (!isDraft) return [...BASE_COLUMNS, MOJRI_COLUMN]
    if (!canAct) return BASE_COLUMNS
    const remove = (row) => decide({
      keys: [keyOf(row)],
      way: 'back',
      call: async () => {
        await api.removeVillage(batch.number, row.village_id)
        return { text: `Village ${row.village_code} is ready to submit again` }
      },
    })
    return [...BASE_COLUMNS, {
      key: 'off', label: <span className="sr-only">Remove</span>, sortable: false,
      cell: (row) => <button type="button" className="wk-link" aria-label={`Remove village ${row.village_code}`} onClick={(e) => { e.stopPropagation(); remove(row) }}>Remove</button>,
    }]
  }, [isDraft, canAct, batch.number, decide])

  const send = (letter) => decide({
    call: async () => {
      await api.markSent(batch.number, { ...letter, no: letter.no.trim() })
      return { text: `Batch #${batch.number} marked as sent, ${plural(batch.villages_count, 'village')}` }
    },
  })
  const cancel = async () => {
    setCancelling(false)
    const done = await decide({
      call: async () => {
        await api.cancelDraft(batch.number)
        return { text: `Draft #${batch.number} cancelled, its villages are ready to submit again` }
      },
    })
    if (done) navigate('/submissions')
  }
  const openLetter = (kind) => openPanel({ kind: 'letter', letter: kind, number: batch.number, saved: batch.letters[kind] ?? {}, onSaved: onReload })

  return (
    <WorkCard label={`Batch #${batch.number}`} className="dta-wide"
      head={<CardHead batch={batch} villageIds={shared} isWhole={shared.length === batch.villages.length} onCancel={() => setCancelling(true)} />}
      foot={isDraft && canAct && <SendForm busy={busy} onSend={send} />}>
      {!isDraft && <BatchLetters letters={batch.letters} canAct={canAct} onOpen={openLetter} />}
      <SortList label={`Villages of batch #${batch.number}`} rows={table.shown} rowKey={keyOf} columns={columns} sort={table.sort} onSort={table.onSort} leaving={leaving}
        empty="No villages match these filters." ticks={ticks} onTick={toggle} onTickAll={() => toggleAll(table.shown)} tickName={(row) => `village ${row.village_code}`} onChoose={toggle} />
      {cancelling && (
        <AskDialog title={`Cancel draft #${batch.number}?`} text="Its villages go back to Ready." yes="Cancel draft" no="Keep it" onYes={cancel} onNo={() => setCancelling(false)} />
      )}
    </WorkCard>
  )
}

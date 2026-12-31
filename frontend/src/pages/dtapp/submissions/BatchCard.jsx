import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AskDialog from '../../../components/work-kit/AskDialog'
import WorkCard from '../../../components/work-kit/WorkCard'
import LetterPath from '../../../components/letter-path/LetterPath'
import { letterDay } from '../../../components/letter-path/letterPath'
import { Chip } from '../cells'
import { plural } from '../words'
import * as api from './api'
import BatchLetters from './BatchLetters'
import { ShareButton } from './SharePanel'
import { useSubmissions } from './submissionsContext'
import VillageGroups, { VillageRow } from './VillageGroups'

/** A batch that has not gone: the two things to do, in their order. */
function SendSteps({ batch, share, busy, onText, onSend }) {
  return (
    <ol className="vg-send">
      <li className="is-picture"><LetterPath letters={null} /></li>
      <li>
        <i aria-hidden="true">1</i>
        <div><b>Give ICT the files</b><p>The village list in Excel and the SSV reports, as a link or a ZIP</p></div>
        {share}
      </li>
      <li>
        <i aria-hidden="true">2</i>
        <div><b>Write the letter in MTN automation</b><p>Its number, date and PDF can be added later <button type="button" className="wk-link" onClick={onText}>Text for the letter</button></p></div>
        <button type="button" className="ik-main-button" disabled={busy} aria-busy={busy || undefined} aria-label={`Mark batch ${batch.number} as sent`} onClick={onSend}>Mark as sent</button>
      </li>
    </ol>
  )
}

/** One batch: before it goes, how to send it; after, its letters and what
 * Mojri says of its villages (UEP-83). */
export default function BatchCard({ batch, villages }) {
  const { decisions, canAct, openPanel, summary } = useSubmissions()
  const { decide, busy, leaving } = decisions
  const navigate = useNavigate()
  const [cancelling, setCancelling] = useState(false)
  const [sending, setSending] = useState(false)
  const isDraft = batch.status === 'draft'
  const day = letterDay(batch.letters, 'mtn')
  const ids = batch.villages.map((row) => row.village_id)
  const share = <ShareButton villageIds={ids} batch={summary.scoped ? undefined : batch.number} from={`batch ${batch.number}`} />

  const remove = (row) => decide({
    keys: [row.village_id],
    way: 'back',
    call: async () => {
      await api.removeVillage(batch.number, row.village_id)
      return { text: `Village ${row.village_code} is back in To send` }
    },
  })
  const send = () => {
    setSending(false)
    decide({
      call: async () => {
        await api.markSent(batch.number)
        return { text: `Batch ${batch.number} marked as sent, ${plural(batch.villages_count, 'village')}` }
      },
    })
  }
  const cancel = async () => {
    setCancelling(false)
    const done = await decide({
      call: async () => {
        await api.cancelDraft(batch.number)
        return { text: `Batch ${batch.number} cancelled, its villages are back in To send` }
      },
    })
    if (done) navigate('/submissions')
  }
  const openLetter = (kind) => openPanel({ kind: 'letter', letter: kind, number: batch.number, saved: batch.letters[kind] ?? {} })

  return (
    <WorkCard label={`Batch ${batch.number}`} className="dta-wide"
      head={(
        <header className="dta-batch-head">
          <div>
            <h2>Batch {batch.number}</h2>
            {isDraft && <Chip tone="soon">Not sent yet</Chip>}
            <span className="dta-tools">
              {!isDraft && share}
              {isDraft && canAct && <button type="button" className="wk-link" onClick={() => setCancelling(true)}>Cancel batch</button>}
            </span>
          </div>
          <p>{plural(batch.sites_count, 'site')}<span>{plural(batch.villages_count, 'village')}</span>{day && <span>sent {day}</span>}{batch.imported && <span>imported</span>}</p>
        </header>
      )}>
      {!isDraft && <BatchLetters letters={batch.letters} canAct={canAct} onOpen={openLetter} />}
      {isDraft && canAct && <SendSteps batch={batch} share={share} busy={busy} onSend={() => setSending(true)} onText={() => openPanel({ kind: 'text', number: batch.number, text: batch.letter_text })} />}
      {isDraft ? (
        <div className="rg-all">
          <section className="rg" aria-label="Villages">
            <header><h3>Villages in this batch<span>{villages.length}</span></h3></header>
            <ul>
              {villages.map((row) => (
                <VillageRow key={row.village_id} row={row} className={leaving?.keys.has(row.village_id) ? 'is-leaving-back' : undefined}>
                  {canAct && <button type="button" className="wk-link" aria-label={`Remove village ${row.village_code}`} onClick={() => remove(row)}>Remove</button>}
                </VillageRow>
              ))}
            </ul>
          </section>
        </div>
      ) : <VillageGroups villages={villages} />}
      {sending && (
        <AskDialog title={`Mark batch ${batch.number} as sent?`} text="It counts as sent from today, and its villages can no longer change. Add the letter when it is signed." yes="Mark as sent" no="Not yet" onYes={send} onNo={() => setSending(false)} />
      )}
      {cancelling && (
        <AskDialog title={`Cancel batch ${batch.number}?`} text="Its villages go back to To send." yes="Cancel batch" no="Keep it" onYes={cancel} onNo={() => setCancelling(false)} />
      )}
    </WorkCard>
  )
}

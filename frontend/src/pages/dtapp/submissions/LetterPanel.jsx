import { useState } from 'react'
import DetailsDrawer from '../../../components/insights-kit/DetailsDrawer'
import { detailMessage } from '../../../lib/apiError'
import { useSaveFile } from '../useSaveFile'
import * as api from './api'
import { LETTERS } from './format'
import { canSend, hasDay, isChanged, newLetter } from './letter'
import LetterFields from './LetterFields'

/** Saves what changed: the letter, or its file alone. */
function saveLetter({ number, kind, saved, letter }) {
  if (!isChanged(letter, saved)) return api.setLetterFile(number, kind, letter.file)
  return api.addLetter(number, kind, { no: letter.no.trim(), date: letter.date, file: letter.file })
}

/** One letter of a sent batch: its number and date, its PDF, or both. */
export default function LetterPanel({ number, kind, saved, onClose, onSaved }) {
  const [letter, setLetter] = useState(() => newLetter(saved))
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const saveFile = useSaveFile()
  const { name } = LETTERS.find((l) => l.kind === kind)
  const isEmpty = !letter.no.trim() && !letter.date
  // The PDF may come before the letter is signed; only the MTN letter must have a number.
  const ready = isChanged(letter, saved) ? (kind === 'mtn' ? canSend(letter) : hasDay(letter)) : Boolean(letter.file) && (isEmpty || hasDay(letter))

  const save = async () => {
    setBusy(true)
    setFailed('')
    try {
      await saveLetter({ number, kind, saved, letter })
      onSaved(`${name}: ${isChanged(letter, saved) ? 'letter saved' : 'PDF saved'}`)
    } catch (err) {
      setFailed(detailMessage(err, 'The letter was not saved. Please try again.'))
      setBusy(false)
    }
  }
  return (
    <DetailsDrawer path={[{ key: kind, name }]} onStep={onClose} onClose={onClose} summary={`Batch ${number}. Copy the number and date from the signed letter.`}
      footer={(
        <>
          {saved.file_id && <button type="button" className="ik-second-button" onClick={() => saveFile(api.letterFileUrl(saved.file_id), 'letter.pdf')}>Open PDF</button>}
          <button type="button" className="ik-main-button" disabled={!ready || busy} aria-busy={busy || undefined} onClick={save}>Save</button>
        </>
      )}>
      <div className="dta-form">
        <LetterFields letter={letter} onChange={setLetter} />
        {failed && <p className="wk-wrong" role="alert">{failed}</p>}
      </div>
    </DetailsDrawer>
  )
}

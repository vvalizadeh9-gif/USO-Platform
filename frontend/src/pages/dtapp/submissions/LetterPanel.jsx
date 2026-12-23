import { useState } from 'react'
import DetailsDrawer from '../../../components/insights-kit/DetailsDrawer'
import { detailMessage } from '../../../lib/apiError'
import { shamsiDay } from '../../../lib/shamsi'
import { Facts } from '../cells'
import { useSaveFile } from '../useSaveFile'
import * as api from './api'
import { LETTERS } from './format'
import { hasDay, isChanged, newLetter } from './letter'
import LetterFields, { LetterFileField } from './LetterFields'

/** Saves what changed: the letter, or its file alone. */
function saveLetter({ number, kind, saved, letter }) {
  if (saved.date && !isChanged(letter, saved)) return api.setLetterFile(number, kind, letter.file)
  return api.addLetter(number, kind, { no: letter.no.trim(), date: letter.date, file: letter.file })
}

/** One letter of a sent batch. The number and date of the MTN letter are the
 * day the batch went, so there only the file can change (UEP-83). */
export default function LetterPanel({ number, kind, saved, onClose, onSaved }) {
  const [letter, setLetter] = useState(() => newLetter(saved))
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const saveFile = useSaveFile()
  const { name } = LETTERS.find((l) => l.kind === kind)
  const isFixed = kind === 'mtn'
  const ready = (letter.file || (!isFixed && isChanged(letter, saved))) && (isFixed || hasDay(letter))

  const save = async () => {
    setBusy(true)
    setFailed('')
    try {
      await saveLetter({ number, kind, saved, letter })
      onSaved(`${name}: ${saved.date ? (letter.file ? 'PDF saved' : 'letter saved') : 'letter added'}`)
    } catch (err) {
      setFailed(detailMessage(err, 'The letter was not saved. Please try again.'))
      setBusy(false)
    }
  }
  return (
    <DetailsDrawer bySide path={[{ key: kind, name }]} onStep={onClose} onClose={onClose} summary={`Letter of batch #${number}`}
      footer={(
        <>
          {saved.file_id && <button type="button" className="ik-second-button" onClick={() => saveFile(api.letterFileUrl(saved.file_id), 'letter.pdf')}>Open PDF</button>}
          <button type="button" className="ik-main-button" disabled={!ready || busy} aria-busy={busy || undefined} onClick={save}>Save</button>
        </>
      )}>
      <div className="dta-form">
        {isFixed ? (
          <>
            <Facts facts={[['Letter no.', saved.no], ['Letter date', shamsiDay(saved.date)]]} />
            <LetterFileField file={letter.file} error={letter.error} onChange={(patch) => setLetter({ ...letter, ...patch })} />
          </>
        ) : <LetterFields letter={letter} onChange={setLetter} />}
        {failed && <p className="wk-wrong" role="alert">{failed}</p>}
      </div>
    </DetailsDrawer>
  )
}

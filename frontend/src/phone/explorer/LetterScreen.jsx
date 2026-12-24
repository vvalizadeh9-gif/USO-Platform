import { useState } from 'react'
import { describeBlobError } from '../../lib/download'
import { letterFiles } from '../../pages/explorer/api'
import { plural } from '../../pages/explorer/explorerModel'
import { fileTabs, letterFacts, letterTitle } from '../../pages/explorer/letterModel'
import LetterView from '../../pages/explorer/LetterView'
import { Stepper, Words } from '../kit/Controls'
import { BarHead, RoundButton } from '../kit/Heads'
import { useGoBack } from '../shell/history'
import Screen from '../shell/Screen'

/** The villages of this site that the letter answers, and how many more. */
function covers(letter, villages) {
  const known = villages.filter(({ id }) => letter.villages.some((v) => v.id === id)).map(({ name, code }) => `${name} ${code ?? ''}`.trim())
  const others = letter.other_villages ? [`${plural(letter.other_villages, 'village')} of other sites`] : []
  return [...known, ...others].join(', ')
}

/** A letter on the whole screen, its files, and the letters before and after. */
export default function LetterScreen({ record, view }) {
  const { letters } = record
  const [at, setAt] = useState(() => Math.max(0, letters.findIndex(({ id }) => id === view.letter)))
  const [open, setOpen] = useState(0), [error, setError] = useState('')
  const back = useGoBack(`/explorer/sites/${record.id}`)
  const letter = letters[at], file = letter.files[open]
  const go = (to) => { setAt(to); setOpen(0); setError('') }
  const save = () => letterFiles(record.id).downloadEvidence(file).catch(async (reason) => setError(await describeBlobError(reason)))
  return (
    <Screen isDeep title={letterTitle(letter)} head={<BarHead title={letterTitle(letter)} onBack={back}>{file && <RoundButton line="download" label="Download this file" onClick={save} />}</BarHead>}>
      <p className="pn-pads pn-lead">{letterFacts(letter)}<br /><span dir="auto">{covers(letter, record.villages)}</span></p>
      {error && <p className="pn-pads pn-late" role="alert">{error}</p>}
      {letters.length > 1 && (
        <div className="pn-pads">
          <Stepper label={`${at + 1} of ${letters.length}`} names={['Earlier letter', 'Later letter']} onBack={at > 0 ? () => go(at - 1) : undefined} onNext={at < letters.length - 1 ? () => go(at + 1) : undefined} />
        </div>
      )}
      {letter.files.length > 1 && (
        <div className="pn-pads"><Words label="Files of this letter" value={String(open)} options={fileTabs(letter.files).map((label, i) => ({ value: String(i), label }))} onChange={(i) => setOpen(Number(i))} /></div>
      )}
      <div className="pn-letter xp-panel"><LetterView key={file?.id ?? letter.id} siteId={record.id} letter={letter} file={file} /></div>
    </Screen>
  )
}

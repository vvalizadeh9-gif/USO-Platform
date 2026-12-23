import { useId, useRef } from 'react'
import Glyph from '../../../components/insights-kit/Glyph'
import { FieldError, TextField } from '../../../components/work-kit/Field'
import ShamsiDateField from '../../../components/work-kit/ShamsiDateField'
import { ACCEPT, letterFileProblem } from './letter'

/** The letter's PDF: choose it, then its name with "Replace". It is never
 * needed, so an error is told and the file is not taken. */
export function LetterFileField({ file, error, onChange }) {
  const id = useId()
  const inputRef = useRef(null)
  const pick = (next) => {
    if (!next) return
    const problem = letterFileProblem(next)
    onChange(problem ? { error: problem } : { file: next, error: '' })
  }
  return (
    <div className="wk-field">
      <span className="wk-label" id={id}>Letter PDF <small>optional</small></span>
      {file ? (
        <span className="dta-picked"><Glyph name="file" size={18} /><bdi title={file.name}>{file.name}</bdi>
          <button type="button" className="wk-link" onClick={() => inputRef.current.click()}>Replace</button></span>
      ) : (
        <button type="button" className="ik-second-button dta-choose" aria-describedby={error ? `${id}-error` : undefined} onClick={() => inputRef.current.click()}>
          <Glyph name="upload" size={18} />Choose file
        </button>
      )}
      <FieldError id={`${id}-error`} role="alert">{error}</FieldError>
      <input ref={inputRef} type="file" hidden accept={ACCEPT} aria-labelledby={id} onChange={(e) => { pick(e.target.files[0]); e.target.value = '' }} />
    </div>
  )
}

/** A letter's number, Shamsi date and PDF.
 * @param {{ letter: import('./letter').LetterForm, onChange: (letter: object) => void }} props */
export default function LetterFields({ letter, onChange }) {
  const change = (patch) => onChange({ ...letter, ...patch })
  return (
    <>
      <TextField label="Letter no." value={letter.no} maxLength={120} onChange={(no) => change({ no })} />
      <ShamsiDateField label="Letter date" value={letter.date} onChange={(date) => change({ date })} />
      <LetterFileField file={letter.file} error={letter.error} onChange={change} />
    </>
  )
}

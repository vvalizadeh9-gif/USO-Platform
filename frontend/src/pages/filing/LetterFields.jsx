// UEP-35: the letter, shared by the filling panel and Fill by letter.
// Row 1: letter number and letter date (Gregorian, typed or picked).
// Row 2: Scan and Attachments, two equal drop boxes, both optional. A file
// dropped anywhere on the block goes to the box its type belongs to.
import { useState } from 'react'
import DriveTestDateField from '../../components/DriveTestDateField'
import FileDrop from '../../components/forms/FileDrop'
import Icon from '../../components/Icon'
import { ATTACHMENT_RULE, SCAN_RULE, ruleFor } from '../../lib/letterFiles'
import { DigitInput } from '../mywork/LetterFields'
import useLetterFiles from './useLetterFiles'
import '../../styles/drive-test-form.css'

export const BLANK_LETTER = Object.freeze({ no: '', date: '', scans: [], attachments: [] })

function FieldError({ id, text }) {
  if (!text) return null
  return <span className="fr-field-error" id={id}><Icon name="warning" size={16} />{text}</span>
}

/**
 * @param {{ idPrefix: string, letter: typeof BLANK_LETTER, setLetter: Function,
 *   errors: { no?: string, date?: string }, today: string, onLeave: (field: string) => void,
 *   compact?: boolean }} props
 */
export default function LetterFields({ idPrefix, letter, setLetter, errors, today, onLeave, compact = false }) {
  const files = useLetterFiles(letter, setLetter)
  const [dragging, setDragging] = useState(false)
  const noId = `${idPrefix}-no`

  const onDrop = (e) => {
    e.preventDefault()
    setDragging(false)
    const dropped = Array.from(e.dataTransfer?.files || [])
    for (const rule of [SCAN_RULE, ATTACHMENT_RULE]) {
      const mine = dropped.filter((f) => ruleFor(f.name) === rule)
      if (mine.length) files.add(rule, mine)
    }
    const stray = dropped.filter((f) => !ruleFor(f.name))
    if (stray.length) files.add(SCAN_RULE, stray)   // shows why it was refused
  }

  return (
    <div
      className={`fr-letterbox fr-appear${compact ? ' is-compact' : ''}${dragging ? ' is-dragging' : ''}`}
      onDragEnter={(e) => { if (e.dataTransfer?.types?.includes('Files')) setDragging(true) }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false) }}
      onDrop={onDrop}
    >
      <div className="fr-letter-row">
        <div className="fr-field">
          <label className="fr-label" htmlFor={noId}>Letter number <span className="fr-req" aria-hidden="true">*</span></label>
          <DigitInput
            id={noId}
            value={letter.no}
            invalid={Boolean(errors.no)}
            placeholder="Number on the letter"
            autoComplete="off"
            maxLength={40}
            aria-required="true"
            aria-describedby={errors.no ? `${noId}-err` : undefined}
            onChange={(no) => setLetter((l) => ({ ...l, no }))}
            onBlur={() => onLeave?.('no')}
          />
          <FieldError id={`${noId}-err`} text={errors.no} />
        </div>
        <div className="fr-field fr-date">
          <DriveTestDateField
            id={`${idPrefix}-date`}
            label="Letter date"
            placeholder="Pick or type a date"
            required
            text={letter.date}
            today={today}
            error={errors.date}
            onChange={(date) => setLetter((l) => ({ ...l, date }))}
            onLeave={() => onLeave?.('date')}
          />
          <FieldError text={errors.date} />
        </div>
      </div>
      <div className="fr-files-row">
        <FileDrop rule={SCAN_RULE} files={letter.scans} compact={compact} routed={dragging}
          onAdd={(list) => files.add(SCAN_RULE, list)} onRemove={(key) => files.remove(SCAN_RULE, key)} />
        <FileDrop rule={ATTACHMENT_RULE} files={letter.attachments} compact={compact} routed={dragging}
          onAdd={(list) => files.add(ATTACHMENT_RULE, list)} onRemove={(key) => files.remove(ATTACHMENT_RULE, key)} />
      </div>
    </div>
  )
}

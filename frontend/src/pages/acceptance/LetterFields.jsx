import DateField from '../../components/work-kit/DateField'
import { FieldError, TextField } from '../../components/work-kit/Field'
import FileField from '../../components/work-kit/FileField'
import { ATTACHMENT_RULE, SCAN_RULE } from '../../lib/letterFiles'
import { toLatinDigits } from '../../lib/persianDigits'

/**
 * The letter: its number, its day and its files. The same on a village's form
 * and on Fill by letter.
 *
 * @param {{ letter: { no: string, date: string, scans: object[], attachments: object[] }, errors: Record<string, string>,
 *   onChange: (patch: object) => void, files: ReturnType<typeof import('./useLetterFiles').default>, today: string }} props
 */
export default function LetterFields({ letter, errors, onChange, files, today }) {
  return (
    <>
      <div className="wk-pair">
        <TextField label="Letter number" value={letter.no} error={errors.no} onChange={(no) => onChange({ no: toLatinDigits(no) })} />
        <DateField label="Letter date" text={letter.date} error={errors.date} today={today} onChange={(date) => onChange({ date })} />
      </div>
      <div className="wk-pair av-files">
        <FileField label="Letter scan" button="Add a scan" rule={SCAN_RULE} files={letter.scans}
          onAdd={(list) => files.add(SCAN_RULE, list)} onRemove={(key) => files.remove(SCAN_RULE, key)} />
        <FileField label="Villages file" button="Excel or ZIP" rule={ATTACHMENT_RULE} files={letter.attachments}
          onAdd={(list) => files.add(ATTACHMENT_RULE, list)} onRemove={(key) => files.remove(ATTACHMENT_RULE, key)} />
      </div>
      <FieldError>{errors.files}</FieldError>
    </>
  )
}

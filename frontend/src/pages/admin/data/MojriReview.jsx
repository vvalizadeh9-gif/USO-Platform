import { useState } from 'react'
import ShamsiDayInput from '../../../components/ShamsiDayInput'
import { useAdmin } from '../kit/adminContext'
import { Go, Quiet } from '../kit/parts'
import { plural } from '../kit/words'
import Review from './Review'
import { sendFile } from './files'

/** Below this share of matched rows it is probably another file. */
const MATCH_FLOOR = .9
const SHOWN = 8
const COLUMNS = [['in_tracker', 'In Mojri'], ['needs_look', 'Needs a look'], ['not_in_tracker', 'Not in Mojri'], ['moving_to_in_tracker', 'New in Mojri']]

const rowText = (r) => `row ${r.row}: ${[r.site_code, r.site_type, r.village_code].map((part) => part || 'empty').join(' / ')}, ${r.reason}`

function warningsOf(data) {
  const { total_rows: total, matched_rows: matched, submissions: sent } = data
  const more = data.exceptions.length - SHOWN + data.exceptions_truncated
  return [
    total > 0 && matched / total < MATCH_FLOOR && `Only ${Math.floor((matched / total) * 100)}% of the rows match a village in UEP. Check the site_code, site_type and village_code columns.`,
    data.exceptions.length > 0 && `Left out: ${data.exceptions.slice(0, SHOWN).map(rowText).join('; ')}${more > 0 ? `; and ${more} more` : ''}.`,
    data.disappeared_count > 0 && `${plural(data.disappeared_count, 'village was', 'villages were')} in the last list and not in this one: ${data.disappeared.slice(0, SHOWN).map((v) => v.village).join(', ')}. They stay as they are.`,
    sent?.outside_uep > 0 && `${plural(sent.outside_uep, 'village is', 'villages are')} in Mojri but never sent from UEP. They will count as sent.`,
    sent?.mismatch > 0 && `${plural(sent.mismatch, 'village is', 'villages are')} in Mojri without a finished drive test. They will not count as sent.`,
  ].filter(Boolean)
}

/** Mojri's list of the villages it has. */
export default function MojriReview({ file, preview, onSaving = () => {}, onDone, onCancel }) {
  const { say, fail } = useAdmin()
  const [day, setDay] = useState('')
  const [busy, setBusy] = useState(false)
  const bring = async () => {
    setBusy(true)
    onSaving(true)
    try {
      const done = await sendFile('/mojri/import/commit', file, { digest: preview.digest, ...(day && { file_date: day }) })
      say(`The Mojri list is in: ${plural(done.villages_matched ?? done.matched_rows, 'village')}`)
      onDone()
    } catch (err) { fail(err); setBusy(false); onSaving(false) }
  }
  return (
    <Review title="This is a Mojri list" file={file} warnings={warningsOf(preview)}
      facts={[[preview.villages_matched ?? preview.matched_rows, 'villages matched'], [preview.unmatched, 'rows left out'], ...(preview.submissions ? [[preview.submissions.follow_ups_closed, 'follow-ups closed']] : [])]}
      acts={<><Go disabled={busy || !preview.matched_rows} onClick={bring}>{busy ? 'Bringing it in' : 'Bring it in'}</Go><Quiet disabled={busy} onClick={onCancel}>Not now</Quiet></>}>
      <table className="adm-counts">
        <thead><tr><th scope="col">Villages</th>{COLUMNS.map(([key, name]) => <th key={key} scope="col">{name}</th>)}</tr></thead>
        <tbody>{['ict', 'cra'].map((authority) => <tr key={authority}><th scope="row">{authority.toUpperCase()}</th>{COLUMNS.map(([key]) => <td key={key}>{preview.authorities[authority][key].toLocaleString('en-US')}</td>)}</tr>)}</tbody>
      </table>
      <label className="adm-line adm-narrow">Date of the list <small>empty means today</small><ShamsiDayInput value={day} onChange={setDay} disabled={busy} aria-label="Date of the list" /></label>
    </Review>
  )
}

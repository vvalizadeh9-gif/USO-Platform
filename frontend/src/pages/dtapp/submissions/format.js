// The words of Submissions, kept apart from the components so they are tested
// on their own.
import { toLatinDigits } from '../../../lib/persianDigits'
import { shamsiDayLabel } from '../../../lib/shamsi'
import { plural } from '../words'

export const REASONS = Object.freeze({ new_dt: 'New DT site', missed: 'Missed', became_target: 'Became هدف', resend: 'Send again' })

/** The three letters of a batch, in the order they are written. */
export const LETTERS = Object.freeze([
  { kind: 'mtn', name: 'MTN to ICT HQ' },
  { kind: 'ict', name: 'ICT HQ to provinces and CRA' },
  { kind: 'cra', name: 'CRA HQ to regions' },
])

/** "1405/08/28" for a Gregorian day or a moment: how these pages write a
 * letter's day, and what the date field holds. Display only; the server does
 * the conversion that counts. */
export function shamsiDay(value) {
  if (!value) return ''
  const moment = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00Z` : value
  return toLatinDigits(shamsiDayLabel(moment) || '')
}

/** "due in 5 days", "due today", "3 days late". */
export function dueWords(days) {
  if (days == null) return ''
  if (days < 0) return `${plural(-days, 'day')} late`
  return days ? `due in ${plural(days, 'day')}` : 'due today'
}

/** Where the two weeks between two batches stand: how far, and in words. */
export function cycleOf(cycle) {
  if (!cycle || cycle.day == null) return { pct: 0, due: '', line: 'No batch sent yet' }
  return {
    pct: Math.max(0, Math.min(100, Math.round((cycle.day / cycle.days) * 100))),
    due: dueWords(cycle.due_in),
    line: `Day ${cycle.day} of ${cycle.days}, #${cycle.last_number} sent ${shamsiDay(cycle.last_date)}`,
  }
}

/** A sent village, by what Mojri says: tone and words. */
export const MOJRI = Object.freeze({
  in_mojri: { tone: 'good', icon: 'tick', label: 'In Mojri' },
  waiting: { tone: '', icon: 'history', label: 'Waiting for Mojri' },
  follow_up: { tone: 'bad', icon: 'warning', label: 'Follow up' },
  resent: { tone: '', icon: 'renew', label: 'Sent again' },
})

/** The three parts of a sent batch's bar. */
export const mojriParts = (split) => [
  { tone: 'good', words: 'in Mojri', count: split?.in_mojri ?? 0 },
  { tone: 'start', words: 'waiting', count: split?.waiting ?? 0 },
  { tone: 'bad', words: 'follow up', count: split?.follow_up ?? 0 },
]

/** One village in the list of a coordinator who only reads. */
export function villageStatus(row) {
  const batch = row.outside_uep ? 'outside UEP' : `#${row.batch_number}`
  switch (row.status) {
    case 'in_draft': return { tone: '', icon: 'file', label: `In draft ${batch}` }
    case 'ready': return { tone: '', icon: 'submit', label: 'Ready to submit' }
    case 'waiting': return { ...MOJRI.waiting, note: row.outside_uep ? 'sent outside UEP' : batch }
    case 'in_mojri': return MOJRI.in_mojri
    case 'follow_up': return { ...MOJRI.follow_up, note: plural(row.days, 'day') }
    default: return { tone: '', icon: 'info', label: row.status }
  }
}

/** The message to paste in a mail: the link, and the villages behind it. */
export function shareMessage({ villages, sites, url, until, rows }) {
  return [
    `SSV files of ${plural(villages, 'village')} on ${plural(sites, 'site')}`,
    `Link, until ${until}: ${url}`,
    '',
    ...rows.map((r) => [r.site_code, r.village_code, r.village_name, r.province].filter(Boolean).join('  ')),
  ].join('\n')
}

/** Rows as Excel takes them from the clipboard. */
export const pasteText = (table) => table.map((line) => line.map((cell) => String(cell ?? '').replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n')

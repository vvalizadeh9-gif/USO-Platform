// What a reviewer reads of a sent test before its KPIs: the result in a few
// words, who sent it and when, and the record of the check.
import { problemsOf } from '../package/kpis'
import { plural } from '../words'

const unique = (values) => [...new Set(values.filter(Boolean))]
const checksOf = (rows) => rows.map((row) => row.check).filter(Boolean)
const tehranTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tehran', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/** `{ tone, icon, title, village? }`: a problem first, then what nobody checked, else a pass. */
export function resultLine(rows, technologies) {
  const problems = problemsOf(rows, technologies)
  if (problems.length === 1) return { tone: 'bad', icon: 'warning', village: problems[0].village, title: problems[0].text }
  if (problems.length) return { tone: 'bad', icon: 'warning', title: `${problems.length} KPIs failed` }
  const unchecked = rows.filter((row) => !row.check).length
  if (unchecked) return { tone: 'open', icon: 'warning', title: unchecked === rows.length ? 'Not checked' : `${plural(unchecked, 'village')} not checked` }
  return { tone: 'good', icon: 'tick', title: rows.length === 1 ? 'The village passed' : `All ${rows.length} villages passed` }
}

/** Who sent the reports, and when the last one was checked. */
export function sentLine(rows) {
  const audits = checksOf(rows).map((check) => check.audit).filter(Boolean)
  if (!audits.length) return ''
  const last = audits.map((audit) => audit.checked_at).sort().at(-1)
  return `${unique(audits.map((audit) => audit.sent_by)).join(', ')}, ${tehranTime.format(new Date(last))}`
}

/** The record of one village's check, for an auditor: [label, value]. */
export function checkFacts({ file, check }) {
  const audit = check?.audit
  return [
    ['Report file', file],
    ['Uploaded by', audit?.sent_by],
    ['Checked (Tehran time)', audit && tehranTime.format(new Date(audit.checked_at))],
    ['File fingerprint (SHA-256)', audit?.sha256],
    ['Rules', audit?.rules],
    ['Not in the report', check?.missing.join(', ')],
  ].filter(([, value]) => value)
}

export const notesOf = (rows) => checksOf(rows).reduce((sum, check) => sum + check.warnings.length, 0)

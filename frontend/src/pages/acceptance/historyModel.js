// History (UEP-82): every filing of a month, read only. The server scopes and
// pages the rows; this names, sorts and joins them.

/** A filing's progress, never its result. */
export const FILING_STATUS = {
  waiting: { name: 'Waiting for check', tone: 'wait' },
  confirmed: { name: 'Confirmed', tone: 'good' },
  returned: { name: 'Returned', tone: 'bad' },
}
export const filingParts = (counts) => Object.entries(FILING_STATUS).map(([key, { name, tone }]) => ({
  key, name, tone, count: counts?.[key] ?? 0,
}))

/** Where a result came from: an imported CPM file, or work done in UEP. */
export const FROM_CPM = 'cpm'
export const SOURCES = { [FROM_CPM]: 'CPM file', uep: 'UEP' }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`

/** Every month: old letters are looked for by village, not by month. */
export const ALL_MONTHS = 'all'
export const ANY_MONTH = { value: ALL_MONTHS, label: 'All months' }

/** "Dec 2026" for "2026-12". */
export function monthName(key) {
  if (key === ALL_MONTHS) return 'all months'
  const [year, month] = String(key).split('-').map(Number)
  return MONTHS[month - 1] ? `${MONTHS[month - 1]} ${year}` : ''
}

/** This month and the ones before it, newest first. */
export const monthOptions = (today, count = 12) => Array.from({ length: count }, (_, i) => {
  const value = monthKey(new Date(today.getFullYear(), today.getMonth() - i, 1))
  return { value, label: monthName(value) }
})

export const FILING_SORTS = {
  name: (row) => row.village_name || row.village_code || '',
  site: (row) => row.site_code || '',
  letter: (row) => row.letter_no || '',
  filed: (row) => row.filed_at || '',
  status: (row) => row.status || '',
}

/** A page added to the rows that are here, without repeating one. */
export function appendPage(rows, page) {
  const seen = new Set(rows.map((row) => row.submission_id))
  return [...rows, ...page.filter((row) => !seen.has(row.submission_id))]
}

/** The technologies of a filing as TechCells reads them. */
export const filedTechs = (techs) => techs.map(({ tech, result }) => ({ tech, state: result }))

const DOTS = { filed: 'wait', waiting: 'wait', returned: 'bad', rejected: 'bad', approved: 'good' }
/** The filing's own steps as Story reads them. */
export const chainSteps = (chain) => chain.map(({ title, date, sub, dot, note, letter, changes }) => ({
  title, date, sub, note, letter, changes, tone: DOTS[dot] ?? 'ink',
}))

/** The filing's letter as LetterViewer reads it. */
export const letterOfFiling = (filing) => ({
  number: filing.letter_no, date: filing.letter_date, date_shamsi: filing.letter_date_shamsi, contractor: null,
  evidence: filing.evidence.map(({ id, role, kind, filename }) => ({ id, kind: role, viewer: kind, filename })),
})

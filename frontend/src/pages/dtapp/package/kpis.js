import { itemsOf } from '../../../components/report-check/reportRoute'

/** How high the limit stands in a picture; a result below it stays under this line. */
export const LIMIT_AT = 0.58

/** A result as a share of its picture: under LIMIT_AT when it failed, above when it passed. */
export function heightOf(value, { limit, unit }) {
  if (value == null) return 0
  if (value < limit) return LIMIT_AT * Math.max(0.12, unit === '%' ? 1 - (limit - value) / 20 : value / limit)
  return LIMIT_AT + 0.06 + 0.34 * (unit === '%' ? (value - limit) / Math.max(0.1, 100 - limit) : Math.min(1, Math.log2(value / limit) / 3.2))
}

/** The KPIs in the words of the page. */
export const NAMES = { level: 'Signal level', quality: 'Signal quality', down: 'Download', least3: 'Over 512 kbps', least4: 'Over 2 Mbps', up: 'Upload' }

export const isBad = (row) => Boolean(row.error) || row.check?.status === 'red'
/** Passed now, or kept from the round before the site was sent back. */
export const isGood = (row) => row.state === 'kept' || (!row.error && row.check?.status === 'green')
export const answerOf = (row, item) => (row.error ? undefined : row.check?.criteria.find((c) => c.label === item.label))

/** Every problem of the checked ZIP, in a few words: `{ village, text, isFolder }`. How to fix it is in Error help. */
export function problemsOf(rows, technologies) {
  const items = itemsOf({ rows, technologies })
  return rows.filter(isBad).flatMap((row) => {
    if (row.error) return [{ village: row.name, text: row.error, isFolder: true }]
    return items.filter((item) => answerOf(row, item)?.ok === false)
      .map((item) => ({ village: row.name, text: `${item.tech} ${NAMES[item.word].toLowerCase()} failed`.replace(/kbps|mbps/, (unit) => unit.replace('mbps', 'Mbps')) }))
  })
}

/** Of several answers together: '' while one is missing, else 'good' or 'bad'. */
export const toneOf = (answers) => (answers.some((a) => a && !a.ok) ? 'bad' : answers.every(Boolean) ? 'good' : '')

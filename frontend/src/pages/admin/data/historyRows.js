/** Every file that came in, as rows of one table, from the three lists the
 * server keeps. No React here. */
import { plural } from '../kit/words'

/** One picture and one name for each kind of file: `[key, icon, name]`. */
export const KINDS = [
  ['cpm', 'table', 'CPM'],
  ['dt', 'car', 'Drive tests'],
  ['ict', 'letter', 'ICT letters'],
  ['cra', 'seal', 'CRA letters'],
  ['budget', 'budget', 'Budget'],
]

const WORK = ['dt', 'ict', 'cra']

/** The kinds a template file holds. A file with nothing of any stays findable. */
export function workKinds(counts) {
  const kinds = WORK.filter((kind) => Object.values(counts?.[kind] ?? {}).some((n) => n > 0))
  return kinds.length ? kinds : [WORK[0]]
}

const cpmRow = (h) => ({
  key: `cpm${h.id}`, cpmId: h.id, kinds: ['cpm'], filename: h.filename, size: h.size_bytes, at: h.created_at, by: h.imported_by_name,
  facts: [[h.new_count, 'new sites'], [h.new_villages_count, 'new villages'], [h.changed_count, 'changed']],
  url: `/admin/cpm/imports/${h.id}/workbook`,
})

const workRow = (b) => ({
  key: `work${b.id}`, batch: b, kinds: workKinds(b.counts), filename: b.filename, size: b.size_bytes, at: b.applied_at, by: b.uploaded_by,
  facts: [[b.counts.records ?? 0, b.counts.records === 1 ? 'record' : 'records']],
  note: b.status === 'undone' ? 'Taken back out' : null,
  url: `/data-import/batches/${b.id}/file`,
  changesUrl: `/data-import/batches/${b.id}/changes.xlsx`,
})

const budgetRow = (source) => (f) => ({
  key: `budget${f.id}`, kinds: ['budget'], filename: f.filename, size: f.size_bytes, at: f.at, by: f.by,
  facts: [], note: f.taken_out ? 'Taken back out' : `${source.name}: ${f.summary}`,
  url: `/budget/files/${f.id}`,
})

/** Newest first. A template file that was checked and never brought in is not one. */
export function historyRows({ cpm = [], work = [], budget = [] }) {
  return [
    ...cpm.map(cpmRow),
    ...work.filter((b) => b.applied_at).map(workRow),
    ...budget.flatMap((source) => source.files.map(budgetRow(source))),
  ].sort((a, b) => new Date(b.at) - new Date(a.at))
}

export const takeBackText = (counts) => {
  const where = [counts.sites && plural(counts.sites, 'site'), counts.villages && plural(counts.villages, 'village')].filter(Boolean).join(' and ')
  return `This takes back ${plural(counts.records ?? 0, 'record')}${where ? ` of ${where}` : ''}. What changed after this file stays.`
}

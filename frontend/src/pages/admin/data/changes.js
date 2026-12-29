/** What a CPM file changes on a site UEP already has. */
const WHAT = { site_type: 'Site type', village_qty: 'Villages', requested_tech: 'Technology' }
const NONE = 'None'
/** A Farsi name between English words keeps its own direction. */
const apart = (name) => (/[\u0600-\u06ff]/.test(name ?? '') ? `\u2068${name}\u2069` : name)

/** The villages of a change, when it is about villages. Older ones hold bare codes. */
function villagesOf(change) {
  try {
    const { added = [], removed = [] } = JSON.parse(change.payload_json || '{}')
    const said = (v) => (typeof v === 'string' ? v : [v.village_code, apart(v.village_name)].filter(Boolean).join(' '))
    return { added: added.map(said), removed: removed.map(said) }
  } catch { return { added: [], removed: [] } }
}

/** One change as a line of the ChangeList; `take` is the answer. */
export function changeRow(change, take = true) {
  const row = { id: keyOf(change), site: change.site_code, what: WHAT[change.change_type] ?? change.field_name, from: change.old_value || NONE, to: change.new_value || NONE, take }
  if (change.change_type !== 'village_qty') return row
  const { added, removed } = villagesOf(change)
  const note = [added.length && `New: ${added.join(', ')}`, removed.length && `Gone: ${removed.join(', ')}`].filter(Boolean).join('. ')
  return { ...row, to: String(Number(change.old_value) + added.length - removed.length), note: note || change.detail, came: added, gone: removed }
}

/** The same change before the import, when it has no id, and after it. */
export const keyOf = (c) => [c.site_code, c.change_type, c.old_value, c.new_value, c.detail].join('|')
export const decisionOf = (row) => (row.take ? 'Accepted' : 'Ignored')

export function takeWords(rows) {
  const taken = rows.filter((row) => row.take).length
  if (taken === rows.length) return `Take all ${taken}`
  return taken === 0 ? `Keep all ${rows.length}` : `Take ${taken}, keep ${rows.length - taken}`
}

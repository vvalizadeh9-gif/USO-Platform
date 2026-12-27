// The notification center's plain functions (UEP-41): how an item looks,
// where it leads, and which group it sits in. Every item, its unread flag and
// the count are the server's (GET /me/notifications/feed).

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const pad = (n) => String(n).padStart(2, '0')

/** The icon tile: colour carries the meaning, the line icon repeats it. */
const TILES = {
  returned: { tone: 'danger', icon: 'undo' },
  dt_sent_back: { tone: 'danger', icon: 'undo' },
  recovery_returned: { tone: 'danger', icon: 'undo' },
  corrected: { tone: 'waiting', icon: 'undo' },
  rejected: { tone: 'danger', icon: 'close' },
  approved: { tone: 'success', icon: 'checkmark' },
  dt_confirmed: { tone: 'success', icon: 'checkmark' },
  filing_to_check: { tone: 'waiting', icon: 'time' },
  recovery_to_check: { tone: 'waiting', icon: 'time' },
  dt_submitted: { tone: 'waiting', icon: 'time' },
  batch_created: { tone: 'waiting', icon: 'send' },
  pip_to_answer: { tone: 'waiting', icon: 'time' },
  batch_remind: { tone: 'danger', icon: 'time' },
}
const NEUTRAL_TILE = { tone: 'neutral', icon: 'chat' }
export const tileOf = (kind) => TILES[kind] || NEUTRAL_TILE

/** "9+" above nine. */
export const badgeText = (n) => (n > 9 ? '9+' : String(n))

/** The bell's name for a screen reader. */
export const bellLabel = (n) => `Notifications, ${n} unread`

const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

/** The week starts on Saturday, as it does in Iran. */
function weekStart(now) {
  const d = dayStart(now)
  d.setDate(d.getDate() - ((d.getDay() + 1) % 7))
  return d
}

/** Today · Earlier this week · Earlier. */
export function groupOf(iso, now) {
  const at = new Date(iso)
  if (at >= dayStart(now)) return 'Today'
  if (at >= weekStart(now)) return 'Earlier this week'
  return 'Earlier'
}

/** Items in their groups, in the server's newest-first order. */
export function grouped(items, now) {
  const out = []
  for (const item of items) {
    const name = groupOf(item.at, now)
    const last = out[out.length - 1]
    if (last?.name === name) last.items.push(item)
    else out.push({ name, items: [item] })
  }
  return out
}

/** Today "10:05", otherwise "2 Dec". */
export function timeLabel(iso, now) {
  const at = new Date(iso)
  if (at >= dayStart(now)) return `${pad(at.getHours())}:${pad(at.getMinutes())}`
  return `${at.getDate()} ${MONTHS[at.getMonth()]}`
}

/**
 * Where a row leads. A village opens its results page with the village
 * selected, or validation while it waits for MTN's check; a site opens the contractor's Drive tests on that site, or the
 * reviewer's Tests list narrowed to it. A confirmed drive test has left the
 * contractor's lists, and its news is that acceptance has started: it opens
 * ICT results.
 */
export function targetPath(item, isContractor) {
  const t = item.target || {}
  if (t.page === 'monthly_plan') return `/monthly-plan?year=${t.year}&month=${t.month}`
  if (t.page === 'submission_batch') return `/submissions/batches/${t.number}`
  if (t.page === 'validation') return `/validation/${String(t.authority).toLowerCase()}`
  if (t.page === 'filing') return `/filing/${String(t.authority).toLowerCase()}?village=${t.village_id}`
  if (isContractor) {
    return item.kind === 'dt_confirmed' ? '/filing/ict' : `/my-drive-tests?tab=todo&item=${t.work_item_id}`
  }
  return `/drive-test?tab=tests&q=${encodeURIComponent(t.site_code || '')}`
}

/** Items with these keys marked read, and the count that follows. */
export function markRead(feed, keys) {
  const set = new Set(keys)
  let cleared = 0
  const items = feed.items.map((i) => {
    if (!i.unread || !set.has(i.key)) return i
    cleared += 1
    return { ...i, unread: false }
  })
  return { ...feed, items, unread_count: Math.max(0, feed.unread_count - cleared) }
}

/** Every item read. */
export const markAllRead = (feed) => ({
  ...feed,
  items: feed.items.map((i) => (i.unread ? { ...i, unread: false } : i)),
  unread_count: 0,
})

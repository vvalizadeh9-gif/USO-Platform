// The items of Resolution 283 as the pages show them.

const item = (tech, word, label, limit, unit) => ({ tech, word, label: `${tech} ${label}`, limit, unit })
const signal = (tech, quality) => [item(tech, 'level', 'signal level', 97, '%'), item(tech, 'quality', 'signal quality', quality, '%')]
const speed = (tech, average, share, up) => [item(tech, 'down', 'download, average', average, 'kbps'), item(tech, tech === '3G' ? 'least3' : 'least4', 'download, minimum', share, '%'), item(tech, 'up', 'upload, average', up, 'kbps')]
/** The items in the order the server answers, with the limits it uses. */
const ITEMS = [...signal('2G', 97), ...signal('3G', 90), ...speed('3G', 1500, 98, 256), ...signal('4G', 90), ...speed('4G', 5000, 98, 1000)]

/** The items of the technologies asked for. When none of them is known, those a
 * report was checked for, or all: the page is never without its result. */
export function itemsOf({ rows, technologies }) {
  const checked = new Set(rows.flatMap((row) => row.check?.criteria.map((c) => c.label) ?? []))
  return [ITEMS.filter((i) => technologies.includes(i.tech)), ITEMS.filter((i) => checked.has(i.label)), ITEMS].find((items) => items.length)
}

/** Never rounded up: 96.996% must not read as the 97% it missed. */
const cut = (value) => (Math.floor(value * 100 + 1e-6) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })
export const shown = (value, unit) => (unit === '%' ? `${cut(value)}%` : `${value < 1000 ? (Math.floor(value + 1e-6) / 1000).toFixed(3) : cut(value / 1000)} Mbps`)

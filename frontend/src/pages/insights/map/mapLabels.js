// Where every name and number of the budget map stands, and the measuring that
// placeNames.js shares for the map of Insights. Text keeps one size on every
// screen and on paper, so it is measured against its shape: name and number
// when both fit, else the number alone, moved a little when it would touch
// another. Worked out from the shapes and not read back from the page, so the
// PDF uses the same answer for its own size.

/** Label size in screen pixels. */
export const LABEL_PX = 14
/** Inter's height above and below the line, in ems. */
const ABOVE = 0.97
const BELOW = 0.25
/** Baselines from the middle of a label, in ems: name, number under it, number alone. */
const NAME_AT = -3 / LABEL_PX
const VALUE_AT = 14 / LABEL_PX
const ALONE_AT = 5 / LABEL_PX
/** Where a label may move to, in pixels at 14px type, nearest first. */
const NUDGES = [[0, 0], [0, -9], [0, 9], [12, 0], [-12, 0], [12, -9], [12, 9], [-12, -9], [-12, 9], [20, 0], [-20, 0],
  [20, 12], [20, -12], [0, 14], [14, 14], [26, 8], [26, -6]]

let pen
/** A canvas used only to measure; null where there is none (tests). */
function measuringPen() {
  if (pen === undefined) pen = typeof Path2D === 'undefined' ? null : document.createElement('canvas').getContext('2d')
  return pen
}

/** Width of a text in ems. */
export function textEms(text, weight) {
  const ctx = measuringPen()
  if (!ctx) return text.length * 0.58
  ctx.font = `${weight} 100px Inter, Vazirmatn, sans-serif`
  return ctx.measureText(text).width / 100
}

/** The page sets numbers in figures of one width, that of the 0. */
export const numberEms = (text) => textEms(text.replace(/\d/g, '0'), 600)

const paths = new Map()
function isInside(path, x, y) {
  const ctx = measuringPen()
  if (!ctx) return true
  if (!paths.has(path)) paths.set(path, new Path2D(path))
  return ctx.isPointInPath(paths.get(path), x, y, 'evenodd')
}

export const boxAt = (x, y, width, top, bottom) => ({ left: x - width / 2, right: x + width / 2, top: y + top, bottom: y + bottom })
export const touches = (a, b) => a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom
function fits(path, box) {
  const [w, h] = [box.right - box.left, box.bottom - box.top]
  return [0, 0.5, 1].every((x) => [0.12, 0.88].every((y) => isInside(path, box.left + w * x, box.top + h * y)))
}

/**
 * @param {{ id: string, name: string, value: string, path: string, at: [number, number] }[]} labels
 * @param {number} type  the type size in map units
 * @param {{ chosen?: string | null, taken?: object[] }} options  taken: boxes to stay clear of
 * @returns {Map<string, { x: number, nameY: number | null, valueY: number, halo: boolean, hidden: boolean, box: object }>}
 *   halo: wider than its shape, so it needs a white edge.
 */
export function placeLabels(labels, type, { chosen = null, taken = [] } = {}) {
  const sized = labels.map((label) => {
    const [x, y] = label.at
    const value = numberEms(label.value) * type
    const whole = { width: Math.max(value, textEms(label.name, 500) * type), top: (NAME_AT - ABOVE) * type, bottom: (VALUE_AT + BELOW) * type }
    const alone = { width: value, top: (ALONE_AT - ABOVE) * type, bottom: (ALONE_AT + BELOW) * type }
    const both = fits(label.path, boxAt(x, y, whole.width, whole.top, whole.bottom))
    const size = both ? whole : alone
    return { ...label, both, size, outside: !both && !fits(label.path, boxAt(x, y, size.width, size.top, size.bottom)) }
  })
  // The chosen place first, then the ones that sit in their own shape.
  const order = [...sized].sort((a, b) => (b.id === chosen) - (a.id === chosen) || a.outside - b.outside)
  const placed = new Map()
  const used = [...taken]
  for (const { id, path, at: [x, y], both, size } of order) {
    const spots = NUDGES.map(([dx, dy]) => [x + (dx * type) / LABEL_PX, y + (dy * type) / LABEL_PX])
    const boxOf = ([a, b]) => boxAt(a, b, size.width, size.top, size.bottom)
    const free = spots.find((spot) => !used.some((box) => touches(boxOf(spot), box)))
    const [px, py] = free ?? spots[0]
    const box = boxOf([px, py])
    if (free) used.push(box)
    placed.set(id, {
      x: px, nameY: both ? py + NAME_AT * type : null, valueY: py + (both ? VALUE_AT : ALONE_AT) * type,
      halo: !fits(path, box), hidden: !free, box,
    })
  }
  return placed
}

/** The two seas, for orientation. */
export const SEAS = Object.freeze([{ name: 'Caspian Sea', x: 478, y: 96 }, { name: 'Persian Gulf', x: 432, y: 838 }])
export const seaBoxes = (type) => SEAS.map((s) => boxAt(s.x, s.y, textEms(s.name, 400) * type, -ABOVE * type, BELOW * type))

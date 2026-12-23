// Scales and curves for the month chart. The drawing is `count` wide (one
// unit per month) and 100 high; y values are percent of the height.

/** From zero to the largest value, for drawings that carry their own numbers. */
export function scaleOf(values) {
  const most = Math.max(1, ...values)
  return (n) => (n / most) * 100
}

/** For running totals: some room under the lowest value, so the lines fill
 * the drawing. */
export function zoomOf(values) {
  const low = Math.min(...values)
  const high = Math.max(...values)
  const min = Math.max(0, low - (high - low) * 0.35)
  const span = Math.max(1, high - min)
  return (n) => ((n - min) / span) * 100
}

/** The months that have a value, as [x, y] of the drawing. */
export function pointsOf(items, valueOf, y) {
  return items.flatMap((item, i) => {
    const value = valueOf(item)
    return value == null ? [] : [[i + 0.5, 100 - y(value)]]
  })
}

const xy = (n) => n.toFixed(3)
const at = ([x, y]) => `${xy(x)},${xy(y)}`

/** The bends of a curve that never swings past its own points (monotone
 * cubic). Works in both directions. */
function bends(points) {
  const slope = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]))
  const turn = points.map((_, i) => {
    const before = slope[i - 1] ?? slope[i]
    const after = slope[i] ?? slope[i - 1]
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after)
  })
  return points.slice(1).map(([x, y], i) => {
    const [px, py] = points[i]
    const third = (x - px) / 3
    return `C${xy(px + third)},${xy(py + turn[i] * third)} ${xy(x - third)},${xy(y - turn[i + 1] * third)} ${at([x, y])}`
  }).join('')
}

export const smooth = (points) => (points.length < 2 ? '' : `M${at(points[0])}${bends(points)}`)

/** The band between two curves with the same months. */
export const between = (top, bottom) => (top.length < 2 ? ''
  : `${smooth(top)}L${at(bottom[bottom.length - 1])}${bends([...bottom].reverse())}Z`)

/** A curve closed down to the ground. */
export const toGround = (points) => (points.length < 2 ? ''
  : `${smooth(points)}L${xy(points[points.length - 1][0])},100L${xy(points[0][0])},100Z`)

/**
 * Heights for the steps, in percent. When the totals dwarf the changes the
 * totals are cut short, and the bars show a break.
 * @param {{ from: number, to: number }[]} steps
 */
export function stepScale(steps) {
  const FOOT = 46
  const levels = steps.flatMap((s) => [s.from, s.to]).filter((n) => n > 0)
  const top = Math.max(1, ...levels)
  const low = Math.min(top, ...levels)
  const cut = levels.length > 0 && low > top * 0.6
  const y = (n) => {
    if (n <= 0) return 0
    return cut ? FOOT + ((100 - FOOT) * (n - low)) / Math.max(1, top - low) : (n / top) * 100
  }
  return { cut, y }
}

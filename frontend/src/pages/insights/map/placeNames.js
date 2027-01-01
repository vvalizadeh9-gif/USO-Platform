// A name on every shape of the map: inside its own shape, a little smaller when
// it must, else beside it on the freest ground near it. Nine regions also have
// room for their number; 31 provinces carry only their name.
//
// The shapes are painted once on a small hidden picture, so "is this spot
// inside?" is a look at one pixel, and every answer is kept: the map opens at
// once. The page and the PDF use the same answer, each for its own text size.
import { boxAt, numberEms, textEms, touches } from './mapLabels'

export { LABEL_PX } from './mapLabels'

const SIZES = [1, 0.9, 0.8]
const SMALLEST = SIZES.at(-1)
/** The hidden picture, in map units; the map is smaller than this. */
const SIDE = 1024
/** More shapes than this and only the names fit. */
const MOST_WITH_NUMBERS = 12
/** Above and below the middle of a label, in ems: a name, and a name over its number. */
const ONE_LINE = { top: -0.5, bottom: 0.5, nameAt: 0.35 }
const TWO_LINES = { top: -1.02, bottom: 1.12, nameAt: -0.16, valueAt: 0.92 }
/** What one corner over a neighbour costs, in pixels of distance. */
const OVER_NEIGHBOUR = 9

/** Every place a label may move to, in pixels at the page's text size, nearest first. */
const SPOTS = (() => {
  const [far, step] = [66, 6]
  const list = []
  for (let dx = -far; dx <= far; dx += step) for (let dy = -far; dy <= far; dy += step) list.push({ dx, dy, away: Math.hypot(dx, dy * 1.2) })
  return list.sort((a, b) => a.away - b.away)
})()

/** A small store: the oldest answer leaves when it is full. */
function memo(most) {
  const store = new Map()
  return (key, make) => {
    if (!store.has(key)) {
      if (store.size >= most) store.delete(store.keys().next().value)
      store.set(key, make())
    }
    return store.get(key)
  }
}
const floors = memo(4)
const widths = memo(400)
const answers = memo(24)
const fonts = () => document.fonts?.status ?? ''

/** For each pixel of the map the number of its shape, from 1; 0 is open ground.
 * Null where nothing can be painted (tests). */
function paint(labels) {
  if (typeof Path2D === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = SIDE
  canvas.height = SIDE
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  labels.forEach((label, i) => {
    ctx.fillStyle = `rgb(${i + 1}, 0, 0)`
    ctx.fill(new Path2D(label.path), 'evenodd')
  })
  const { data } = ctx.getImageData(0, 0, SIDE, SIDE)
  const ids = new Uint8Array(SIDE * SIDE)
  for (let i = 0; i < ids.length; i += 1) if (data[i * 4 + 3] > 127) ids[i] = data[i * 4]
  return ids
}

/**
 * @param {{ id: string, name: string, value: string, path: string, at: [number, number] }[]} labels
 * @param {number} type  the type size in map units
 * @param {number} px  the type size in pixels, which the distances are written for
 * @returns {Map<string, { x: number, nameY: number, valueY: number | null, halo: boolean, scale: number, box: object }>}
 *   halo: outside its own shape, so it needs a white edge. scale: how much smaller than `type`.
 */
export function placeNames(labels, type, px = 14) {
  if (!labels.length) return new Map()
  const two = labels.length <= MOST_WITH_NUMBERS
  const shapes = labels.map((l) => l.id).join()
  const key = [shapes, type.toFixed(2), two ? labels.map((l) => l.value).join() : '', fonts()].join('|')
  return answers(key, () => work(labels, type, type / px, two ? TWO_LINES : ONE_LINE, floors(shapes, () => paint(labels))))
}

function work(labels, type, unit, lines, ids) {
  const two = lines.valueAt != null
  const shapeAt = (x, y) => (x < 0 || y < 0 || x >= SIDE || y >= SIDE ? 0 : ids[Math.floor(y) * SIDE + Math.floor(x)])
  const emsOf = ({ name, value }) => widths(`${name}|${two ? value : ''}|${fonts()}`, () => Math.max(textEms(name, 500), two ? numberEms(value) : 0))
  const middle = ({ at: [x, y] }, { dx, dy }) => [x + dx * unit, y + dy * unit]
  const boxOf = (label, scale, spot) => boxAt(...middle(label, spot), emsOf(label) * type * scale, lines.top * type * scale, lines.bottom * type * scale)
  const points = (box, xs, ys) => xs.flatMap((x) => ys.map((y) => shapeAt(box.left + (box.right - box.left) * x, box.top + (box.bottom - box.top) * y)))

  const used = []
  const placed = new Map()
  const isFree = (box) => !used.some((other) => touches(box, other))
  const put = (label, scale, spot, halo) => {
    const [x, y] = middle(label, spot)
    const box = boxOf(label, scale, spot)
    used.push(box)
    placed.set(label.id, { x, nameY: y + lines.nameAt * type * scale, valueY: two ? y + lines.valueAt * type * scale : null, halo, scale, box })
  }
  if (!ids) {
    labels.forEach((label) => put(label, 1, { dx: 0, dy: 0 }, false))
    return placed
  }

  const inside = []
  const outside = []
  labels.forEach((label, i) => {
    const mine = i + 1
    for (const scale of SIZES) {
      const spots = SPOTS.filter((spot) => points(boxOf(label, scale, spot), [0, 0.25, 0.5, 0.75, 1], [0.04, 0.5, 0.92]).every((id) => id === mine))
      if (spots.length) return inside.push({ label, scale, spots })
    }
    return outside.push({ label, mine })
  })
  // The shape with the least room chooses first.
  for (const { label, scale, spots } of inside.sort((a, b) => a.spots.length - b.spots.length)) {
    put(label, scale, spots.find((spot) => isFree(boxOf(label, scale, spot))) ?? spots[0], false)
  }
  for (const { label, mine } of outside) {
    let best = null
    for (const spot of SPOTS) {
      if (best && spot.away >= best.cost) break
      const box = boxOf(label, SMALLEST, spot)
      if (!isFree(box)) continue
      const cost = spot.away + OVER_NEIGHBOUR * points(box, [0.05, 0.35, 0.65, 0.95], [0.1, 0.9]).filter((id) => id && id !== mine).length
      if (!best || cost < best.cost) best = { spot, cost }
    }
    put(label, SMALLEST, best?.spot ?? { dx: 0, dy: 0 }, true)
  }
  return placed
}

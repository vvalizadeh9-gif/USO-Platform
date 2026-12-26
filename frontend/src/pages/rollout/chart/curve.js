// The golden curve: a level place for every step and a soft fall between them.
// ICT and CRA work at the same time on the drive-tested villages, so that level
// goes on over both, pale, and each fills it from the floor by itself. Every
// height is villages. Geometry first, then the drawing by time.

/** Room for a step's words over its level, and for "In parallel" over a full one. */
export const WORDS = 112
const HEAD = 18
/** The lowest level that has room for its rate inside it. */
const RATE_ROOM = 26

const clamp = (x) => Math.min(1, Math.max(0, x))
const easeOut = (x) => 1 - (1 - clamp(x)) ** 4
const smooth = (x) => { const t = clamp(x); return t * t * (3 - 2 * t) }

export const isApproval = (key) => key === 'ict_approved' || key === 'cra_approved'
export const isGoal = (key) => key === 'both_approved'

/** How far a fall reaches to each side of the border of two steps. */
const fallOf = (width) => width * (width < 120 ? 0.17 : 0.24)
const heightOf = (part, h) => Math.max(part > 0 ? 4 : 0, Math.max(0, h - WORDS - HEAD) * clamp(part))

/**
 * Every step's column in a w×h box: `own` is its height, `level` the height its
 * words stand on (for an approval, the drive-tested one).
 */
export function columnsOf(steps, w, h) {
  const width = w / steps.length
  const tested = heightOf(steps.find((step) => step.key === 'dt_done')?.part ?? 0, h)
  return steps.map((step, i) => {
    const own = heightOf(step.part, h)
    // The last level is flat to the edge, so its middle is further right.
    const shift = i === steps.length - 1 ? fallOf(width) / 2 : 0
    return {
      step, own, width, left: width * i, mid: width * (i + 0.5) + shift,
      level: isApproval(step.key) ? tested : own,
      hasRateInside: own >= RATE_ROOM,
    }
  })
}

function edgeOf(columns, w, h) {
  const path = new Path2D()
  path.moveTo(0, h - columns[0].level)
  columns.slice(1).forEach((column, i) => {
    const reach = fallOf(column.width)
    const [from, to] = [h - columns[i].level, h - column.level]
    path.lineTo(column.left - reach, from)
    path.bezierCurveTo(column.left, from, column.left, to, column.left + reach, to)
  })
  path.lineTo(w, h - columns.at(-1).level)
  return path
}

function gradient(ctx, [x1, y1, x2, y2], stops) {
  const fill = ctx.createLinearGradient(x1, y1, x2, y2)
  stops.forEach(([at, colour]) => fill.addColorStop(clamp(at), colour))
  return fill
}

/** It pours in from the left, with a round front. */
function clipToFront(ctx, t, w, h) {
  const head = smooth(t / 1.9) * (w + 60)
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(head - 60, 0)
  ctx.quadraticCurveTo(head, h / 2, head - 60, h)
  ctx.lineTo(0, h)
  ctx.clip()
}

function drawLevel(ctx, t, { w, h, columns, colours: c }, edge, area) {
  const at = (column) => column / columns.length
  const across = [0, 0, w, 0]
  ctx.save()
  clipToFront(ctx, t, w, h)
  ctx.fillStyle = gradient(ctx, across, [[0, c.areaFrom], [at(3), c.areaTo], [at(3), c.open], [at(5), c.open], [at(5), c.goal], [1, c.goal]])
  ctx.fill(area)
  ctx.shadowColor = c.glow
  ctx.shadowBlur = 16
  ctx.shadowOffsetY = 6
  ctx.lineWidth = 5
  ctx.strokeStyle = gradient(ctx, across, [[0, c.lineFrom], [at(2.88), c.lineTo], [at(3.18), c.lineOpen], [at(4.82), c.lineOpen], [at(5.18), c.lineGoal]])
  ctx.stroke(edge)
  ctx.restore()
}

/** ICT and CRA rise together. */
function drawApprovals(ctx, t, { h, columns, colours }) {
  const rise = easeOut((t - 1.3) / 1.3)
  columns.filter((column) => isApproval(column.step.key)).forEach(({ own, left, width }) => {
    const tall = own * rise
    const corner = Math.min(14, tall)
    ctx.fillStyle = gradient(ctx, [0, h - tall, 0, h], [[0, colours.approvedFrom], [1, colours.approvedTo]])
    ctx.beginPath()
    ctx.roundRect(left + 7, h - tall, width - 14, tall, [corner, corner, 0, 0])
    ctx.fill()
  })
}

/** A light over it, once. */
function drawShine(ctx, t, { h, columns, colours }, area) {
  const run = clamp((t - 2.4) / 2)
  if (run <= 0 || run >= 1) return
  const end = columns.at(-1).left
  const x = run * (end + 240) - 120
  ctx.save()
  ctx.clip(area)
  ctx.fillStyle = gradient(ctx, [x - 110, 0, x + 110, 0], [[0, colours.clear], [0.5, colours.shine], [1, colours.clear]])
  ctx.fillRect(x - 110, 0, Math.max(0, Math.min(220, end - x + 110)), h)
  ctx.restore()
}

/** The other steps step back from the one pointed at. */
function drawDim(ctx, { h, columns, at, colours }, area) {
  if (!at) return
  ctx.save()
  ctx.clip(area)
  ctx.fillStyle = colours.dim
  columns.filter((column) => column.step.key !== at).forEach(({ left, width }) => ctx.fillRect(left, 0, width, h))
  ctx.restore()
}

/** Thin borders between the first three steps. */
function drawSplits(ctx, t, { h, columns, colours }) {
  ctx.save()
  ctx.globalAlpha = easeOut((t - 1.6) / 0.8)
  ctx.strokeStyle = colours.split
  ctx.lineWidth = 1
  columns.slice(1, 3).forEach(({ left, level }) => {
    ctx.beginPath()
    ctx.moveTo(left, h - level + 4)
    ctx.lineTo(left, h)
    ctx.stroke()
  })
  ctx.restore()
}

/** Seconds until nothing moves any more. */
export const LASTS = 5

/** The chart `t` seconds after it came on screen. `scene`: w, h, columns,
 * colours, and `at`, the step pointed at. */
export function drawCurve(ctx, t, scene) {
  const { w, h, columns } = scene
  const edge = edgeOf(columns, w, h)
  const area = new Path2D(edge)
  area.lineTo(w, h)
  area.lineTo(0, h)
  area.closePath()
  drawLevel(ctx, t, scene, edge, area)
  drawApprovals(ctx, t, scene)
  drawShine(ctx, t, scene, area)
  drawDim(ctx, scene, area)
  drawSplits(ctx, t, scene)
}

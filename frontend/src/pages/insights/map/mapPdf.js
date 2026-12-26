// The PDF of the Map page: one A4 page, landscape, drawn as shapes and real
// text, so it stays sharp and can be searched. It shows what the page shows:
// the layer, Done or Pending, % or Qty, and the chosen place.
import interRegular from '../../../assets/fonts/pdf/Inter_400Regular.ttf?url'
import interSemiBold from '../../../assets/fonts/pdf/Inter_600SemiBold.ttf?url'
import poppinsSemiBold from '../../../assets/fonts/pdf/Poppins_600SemiBold.ttf?url'
import {
  BANDS, SHAPE_WORDS, bandNames, baseLine, figuresOf, fmtNumber, fmtShare, fmtValue, isBehind, shortName, sizeOf,
  sortRows, firstSort, titleOf, toneOf,
} from './coverageMap'
import { SEAS, placeLabels, seaBoxes } from './mapLabels'
import iranMap from './iranMap.json'

const FONTS = [
  { url: interRegular, file: 'Inter-Regular.ttf', name: 'Inter', style: 'normal' },
  { url: interSemiBold, file: 'Inter-SemiBold.ttf', name: 'Inter', style: 'bold' },
  { url: poppinsSemiBold, file: 'Poppins-SemiBold.ttf', name: 'Poppins', style: 'bold' },
]
/** The page and its two columns, in millimetres. */
const PAGE = { width: 297, side: 10, band: 15, body: 34, bottom: 201 }
const MAP_BOX = { x: PAGE.side, y: PAGE.body, width: 162, height: 164 }
const COLUMN = { x: 183, width: 104 }
const POINT = 0.3528 // millimetres
const TEXT = 8
const SMALL = 7.5
const [, , MAP_WIDTH, MAP_HEIGHT] = iranMap.viewBox.split(' ').map(Number)

/** The page's own colours, read from its tokens. */
function readColours(tone) {
  const css = getComputedStyle(document.documentElement)
  const read = (name) => css.getPropertyValue(`--uep-${name}`).trim() || 'black'
  return {
    ink: read('hm-ink'), sub: read('hm-sub'), card: read('hm-card'), line: read('hm-line'), yellow: read('hm-yellow'), soft: read('hm-soft'),
    off: read('ik-off'), start: read('ik-start'), behind: read('ik-bad'), hatch: read('map-hatch'),
    air: read('ik-air'), done: read('ik-done'), pending: read('ik-wait'), grey: read('ik-none'),
    bands: BANDS.map((_, i) => read(`map-${tone}-${i}`)),
  }
}

async function loadBase64(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Font not loaded: ${url}`)
  const bytes = new Uint8Array(await res.arrayBuffer())
  let text = ''
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(text)
}

async function newDocument() {
  const [{ jsPDF }, ...files] = await Promise.all([import('jspdf'), ...FONTS.map((f) => loadBase64(f.url))])
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true })
  FONTS.forEach(({ file, name, style }, i) => {
    doc.addFileToVFS(file, files[i])
    doc.addFont(file, name, style)
  })
  return doc
}

/** The few marks the page is made of, in one set of colours. */
function penOf(doc, colours) {
  return {
    doc, colours,
    write(text, x, y, { size = TEXT, bold = false, title = false, color = colours.ink, align = 'left', halo = false } = {}) {
      doc.setFont(title ? 'Poppins' : 'Inter', bold || title ? 'bold' : 'normal').setFontSize(size).setTextColor(color)
      if (halo) {
        doc.setDrawColor(colours.card).setLineWidth(0.7)
        doc.text(text, x, y, { align, renderingMode: 'stroke' })
      }
      doc.text(text, x, y, { align })
    },
    bar(x, y, width, height, color) {
      if (width <= 0.05) return
      doc.setFillColor(color)
      doc.roundedRect(x, y, width, height, Math.min(0.5, width / 2), 0.5, 'F')
    },
    chosen(x, y, width, height) {
      doc.setFillColor(colours.soft)
      doc.roundedRect(x - 2, y, width + 4, height, 1, 1, 'F')
    },
    tick(x, y, height) {
      doc.setFillColor(colours.ink)
      doc.rect(x - 0.15, y, 0.3, height, 'F')
    },
    rule(x, y, width, color) {
      doc.setDrawColor(color).setLineWidth(0.2)
      doc.line(x, y, x + width, y)
    },
  }
}

/** Runs one shape as a path. The caller fills, strokes or clips it. */
function trace(doc, path, at) {
  for (const [, op, xy] of path.matchAll(/([MLZ])([^MLZ]*)/g)) {
    if (op === 'Z') doc.close()
    else {
      const [x, y] = at(...xy.split(',').map(Number))
      if (op === 'M') doc.moveTo(x, y)
      else doc.lineTo(x, y)
    }
  }
}

/** Slanted lines inside one shape: too few to compare. */
function hatch({ doc, colours }, shape, at) {
  const reach = 60
  const [x, y] = at(...shape.label)
  doc.saveGraphicsState()
  trace(doc, shape.path, at)
  doc.clipEvenOdd()
  doc.discardPath()
  doc.setDrawColor(colours.hatch).setLineWidth(0.35)
  for (let step = -reach; step < reach; step += 1.6) doc.line(x + step - reach / 2, y + reach / 2, x + step + reach / 2, y - reach / 2)
  doc.restoreGraphicsState()
}

function drawMap(pen, model) {
  const { doc, colours } = pen
  const { layer, rows, place } = model
  const scale = Math.min(MAP_BOX.width / MAP_WIDTH, MAP_BOX.height / MAP_HEIGHT)
  const left = MAP_BOX.x + MAP_BOX.width - MAP_WIDTH * scale
  const at = (x, y) => [left + x * scale, MAP_BOX.y + y * scale]
  const shapes = layer.shape === 'region' ? iranMap.regions : iranMap.provinces
  const byId = new Map(rows.map((r) => [r.id, r]))
  const edge = (path, color, width) => {
    trace(doc, path, at)
    doc.setDrawColor(color).setLineWidth(width)
    doc.stroke()
  }
  doc.setLineJoin('round')
  for (const [id, shape] of Object.entries(shapes)) {
    const row = byId.get(id)
    trace(doc, shape.path, at)
    doc.setFillColor(row?.band == null ? colours.off : colours.bands[row.band])
    doc.fillEvenOdd()
    if (row && row.band == null) hatch(pen, shape, at)
    edge(shape.path, colours.card, 0.3)
  }
  if (layer.shape === 'region') Object.values(iranMap.provinces).forEach((p) => edge(p.path, colours.card, 0.08))
  if (place) edge(shapes[place.id].path, colours.ink, 0.7)
  drawLabels(pen, model, shapes, at, scale)
  drawScale(pen, model)
}

function drawLabels(pen, { rows, measure, place }, shapes, at, scale) {
  const { colours } = pen
  const type = (SMALL * POINT) / scale
  SEAS.forEach((sea) => pen.write(sea.name, ...at(sea.x, sea.y), { size: SMALL, color: colours.sub, align: 'center' }))
  const drawn = rows.filter((r) => shapes[r.id])
  const labels = placeLabels(
    drawn.map((r) => ({ id: r.id, name: shortName(r.name), value: fmtValue(r, measure.form), path: shapes[r.id].path, at: shapes[r.id].label })),
    type, { chosen: place?.id, taken: seaBoxes(type) },
  )
  for (const row of drawn) {
    const label = labels.get(row.id)
    if (label.hidden) continue
    const halo = label.halo || row.band == null
    const look = { size: SMALL, align: 'center', halo, color: !halo && row.band >= 4 ? colours.card : colours.ink }
    if (label.nameY != null) pen.write(shortName(row.name), ...at(label.x, label.nameY), look)
    pen.write(fmtValue(row, measure.form), ...at(label.x, label.valueY), { ...look, bold: true })
  }
}

function drawScale(pen, { rows, max, measure }) {
  const { colours } = pen
  const lines = bandNames(measure.form, max).map((name, i) => [name, colours.bands[i]]).reverse()
  if (rows.some((r) => r.band == null)) lines.push(['Too few to compare', colours.hatch])
  let y = MAP_BOX.y + MAP_BOX.height - lines.length * 5 + 3
  for (const [name, color] of lines) {
    pen.bar(MAP_BOX.x, y - 2.6, 5, 3.4, color)
    pen.write(name, MAP_BOX.x + 7, y, { color: colours.sub })
    y += 5
  }
}

/** The steps card. @returns {number} where it ends */
function drawSteps(pen, { layer, layers, data, place, names }) {
  const { colours } = pen
  const { x, width } = COLUMN
  const [right, villages, sites, bars] = [x + width, x + 47, x + 60, x + 64]
  const barWidth = right - 11 - bars
  const row = place ? place.row : data.total
  let y = PAGE.body
  pen.write(place ? place.name : names.whole, x, y, { size: 12, title: true })
  y += 6
  pen.write('Villages', villages, y, { color: colours.sub, align: 'right' })
  pen.write('Sites', sites, y, { color: colours.sub, align: 'right' })
  if (place) pen.write(`| ${names.national}`, right, y, { color: colours.sub, align: 'right' })
  y += 5.5
  for (const step of [{ key: 'total', name: names.total }, ...layers]) {
    const size = sizeOf(row, step.key)
    if (step.key === layer.key) pen.chosen(x, y - 3.7, width, 5.2)
    pen.write(step.name, x, y)
    pen.write(fmtNumber(size.villages), villages, y, { bold: true, align: 'right' })
    pen.write(fmtNumber(size.sites), sites, y, { color: colours.sub, align: 'right' })
    if (step.of) {
      const { rate } = figuresOf(row, step.key)
      const national = place ? figuresOf(data.total, step.key).rate : null
      pen.bar(bars, y - 2, barWidth, 1.8, colours.line)
      pen.bar(bars, y - 2, (barWidth * (rate ?? 0)) / 100, 1.8, colours[step.tone])
      if (national != null) pen.tick(bars + (barWidth * national) / 100, y - 2.7, 3.2)
      pen.write(fmtShare(rate), right, y, { bold: true, align: 'right', color: isBehind(rate, national) ? colours.behind : colours.ink })
    }
    y += 5.3
  }
  return y
}

/** Every place on the one page: the lines share the height that is left. */
function drawPlaces(pen, model, top) {
  const { layer, measure, rows, unplaced, place, total } = model
  const { colours } = pen
  const { x, width } = COLUMN
  const [right, count, bars] = [x + width, x + 60, x + 64]
  const barWidth = right - 11 - bars
  const longest = Math.max(1, total.rate ?? 0, ...rows.map((r) => r.rate ?? 0))
  const tone = colours[toneOf(layer, measure.state)]
  pen.write(SHAPE_WORDS[layer.shape].title, x, top, { size: 12, title: true })
  pen.write(layer.unit === 'sites' ? 'Sites' : 'Villages', count, top, { color: colours.sub, align: 'right' })
  pen.write(titleOf(layer, measure.state), right, top, { color: colours.sub, align: 'right' })
  pen.rule(x, top + 2, width, colours.line)

  const pitch = Math.min(5.2, (PAGE.bottom - top - 2) / (rows.length + unplaced.length + 1.4))
  let y = top + 2 + pitch * 0.85
  const line = (row, { color, bold = false, text = colours.ink }) => {
    pen.write(row.name, x, y, { size: SMALL, bold })
    pen.write(fmtNumber(row.count), count, y, { size: SMALL, bold, align: 'right' })
    pen.bar(bars, y - 1.8, (barWidth * (row.rate ?? 0)) / longest, 1.6, color)
    pen.write(fmtShare(row.rate), right, y, { size: SMALL, bold: true, align: 'right', color: text })
  }
  for (const row of sortRows(rows, firstSort(measure))) {
    const { few } = row.figures
    if (row.id === place?.id) pen.chosen(x, y - pitch * 0.72, width, pitch)
    line(row, { color: few ? colours.grey : tone, text: !few && isBehind(row.rate, total.rate, measure.state) ? colours.behind : colours.ink })
    if (total.rate != null) pen.tick(bars + (barWidth * total.rate) / longest, y - 2.2, 2.4)
    y += pitch
  }
  for (const row of unplaced) {
    line(row, { color: colours.grey })
    y += pitch
  }
  pen.rule(x, y - pitch * 0.7, width, colours.start)
  y += pitch * 0.25
  line(total, { color: tone, bold: true })
}

function drawTitle(pen, { layer, measure }, now) {
  const { doc, colours } = pen
  const title = titleOf(layer, measure.state)
  const day = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  doc.setFillColor(colours.yellow)
  doc.roundedRect(PAGE.side, PAGE.side, PAGE.width - 2 * PAGE.side, PAGE.band, 4, 4, 'F')
  pen.write(title, PAGE.side + 6, 19.8, { size: 16, title: true })
  const after = PAGE.side + 6 + doc.getTextWidth(title) + 5
  pen.write(baseLine(layer, measure.form), after, 19.6, { size: 9 })
  pen.write(`UEP Map, ${day}`, PAGE.width - PAGE.side - 6, 19.6, { size: 9, align: 'right' })
}

/** @param {object} model  what MapPage works out for the screen
 * @returns {Promise<Blob>} */
export async function buildMapPdf(model, now = new Date()) {
  const [doc] = await Promise.all([newDocument(), document.fonts?.ready])
  const pen = penOf(doc, readColours(toneOf(model.layer, model.measure.state)))
  doc.setProperties({ title: `UEP Map, ${titleOf(model.layer, model.measure.state)}`, creator: 'UEP' })
  drawTitle(pen, model, now)
  drawMap(pen, model)
  drawPlaces(pen, model, drawSteps(pen, model) + 5)
  return doc.output('blob')
}

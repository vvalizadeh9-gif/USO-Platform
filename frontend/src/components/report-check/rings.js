/**
 * The rings of <uep-report-route> (UEP-85). The outer line is the upload; inside
 * it is a ring for each technology, cut into its items. All start at the top,
 * beside their name, and the centre says the count.
 *
 * update({ up, isLive, isUploading, isRefused, tone, answers, groups, hot, isStill, count, unit, uploadWord })
 *   answers: one for each item, { ok } or null; groups: [{ tech, of: item numbers }]; hot: the item pointed at
 */
const TAU = Math.PI * 2
const TOP = -Math.PI / 2
const SWEEP = TAU * 0.75
/** A canvas takes no variables, so the colours are read from the styles once. */
const COLORS = ['track', 'upload', 'part', 'part-end', 'part-bad', 'good-ink', 'bad-ink', 'ink', 'paper']
const UPLOAD_AT = 0.955
const SMALL = 230
/** Below this the names would touch; the board beside the rings has them too. */
const NAMED = 160

export default function rings(host) {
  const canvas = document.createElement('canvas')
  const centre = document.createElement('div')
  centre.className = 'centre'
  const count = document.createElement('b')
  const unit = document.createElement('span')
  centre.append(count, unit)
  host.append(canvas, centre)
  const g = canvas.getContext?.('2d')
  let state, colors, frame = 0, last = 0, up = null
  const fills = []
  const lights = []

  const arc = (radius, from, to, width, color) => {
    g.lineWidth = width
    g.strokeStyle = color
    g.beginPath()
    g.arc(0, 0, radius, from, to)
    g.stroke()
  }

  function tick(time) {
    frame = 0
    if (!state || !host.isConnected) return
    const seconds = Math.min(0.05, (time - last) / 1000 || 0.016)
    last = time
    const size = Math.floor(Math.min(host.clientWidth, host.clientHeight, 400))
    if (!g || size < 40) return
    const scale = Math.min(3, window.devicePixelRatio || 1)
    if (canvas.height !== Math.round(size * scale) || !canvas.style.width) {
      canvas.width = canvas.height = Math.round(size * scale)
      canvas.style.width = canvas.style.height = `${size}px`
    }
    const { answers, isLive, isUploading, isRefused, tone, hot, isStill } = state
    const isSmall = size < SMALL
    if (!colors) {
      const style = getComputedStyle(host)
      colors = Object.fromEntries(COLORS.map((name) => [name, style.getPropertyValue(`--${name}`).trim()]))
    }
    let isMoving = false
    const toward = (from, to, tau) => {
      const next = isStill || Math.abs(to - from) < 0.002 ? to : from + (to - from) * (1 - Math.exp(-seconds / tau))
      isMoving ||= next !== to
      return next
    }
    const upTo = isLive ? state.up : isRefused || answers.some(Boolean) ? 1 : 0
    up = up == null || upTo < up ? (isLive ? 0 : upTo) : up
    up = toward(up, upTo, 0.18)

    // The drawing goes from -1 to 1 in both directions.
    g.setTransform(scale * size / 2, 0, 0, scale * size / 2, scale * size / 2, scale * size / 2)
    g.clearRect(-1, -1, 2, 2)
    g.lineCap = 'round'
    const px = 2 / size
    // Text is set in whole pixels; in the units of the drawing its letters would touch.
    const name = (text, radius, color, weight, room, fontSize) => {
      if (size < NAMED) return
      g.save()
      g.setTransform(scale, 0, 0, scale, scale * size / 2, scale * size / 2)
      g.font = `${weight} ${fontSize}px Poppins, Inter, sans-serif`
      g.textAlign = 'right'
      g.textBaseline = 'middle'
      g.fillStyle = color
      g.fillText(text, -room * size / 2 - (isSmall ? 6 : 10), -radius * size / 2 + 1)
      g.restore()
    }

    const line = Math.max(px * 3, 0.018)
    arc(UPLOAD_AT, TOP, TOP + SWEEP, line, colors.track)
    if (up > 0.003) arc(UPLOAD_AT, TOP, TOP + SWEEP * up, line, isLive ? colors.upload : isRefused ? colors['part-bad'] : colors.part)
    if (isUploading && up > 0.003) {
      const at = TOP + SWEEP * up
      g.fillStyle = colors.paper
      g.strokeStyle = colors.ink
      g.lineWidth = px * 2
      g.beginPath()
      g.arc(Math.cos(at) * UPLOAD_AT, Math.sin(at) * UPLOAD_AT, px * 5, 0, TAU)
      g.fill()
      g.stroke()
    }
    if (!isSmall) name(state.uploadWord, UPLOAD_AT, isRefused ? colors['bad-ink'] : colors.ink, 500, 0, 15)

    const shade = g.createConicGradient(TOP, 0, 0)
    shade.addColorStop(0, colors.part)
    shade.addColorStop(0.75, colors['part-end'])
    shade.addColorStop(1, colors.part)
    const step = 0.485 / 3
    const width = step * 0.6
    state.groups.forEach(({ tech, of }, nth) => {
      const radius = UPLOAD_AT - step * 0.92 - nth * step
      // Between two parts there is room for both round ends.
      const gap = (width + px * 4) / radius
      const each = (SWEEP - gap * (of.length - 1)) / of.length
      of.forEach((n, i) => {
        const from = TOP + i * (each + gap)
        fills[n] = toward(fills[n] ?? 0, answers[n] ? 1 : 0, 0.11)
        lights[n] = toward(lights[n] ?? 1, hot == null || hot === n ? 1 : 0.25, 0.07)
        arc(radius, from, from + each, width, colors.track)
        if (fills[n] <= 0.01) return
        g.globalAlpha = lights[n]
        arc(radius, from, from + each * fills[n], width, answers[n]?.ok === false ? colors['part-bad'] : shade)
        g.globalAlpha = 1
      })
      const known = of.filter((n) => answers[n])
      const color = known.some((n) => !answers[n].ok) ? colors['bad-ink'] : known.length === of.length ? colors['good-ink'] : colors.ink
      name(tech, radius, color, 600, width / 2, isSmall ? 13 : 18)
    })

    centre.style.fontSize = `${size / 20}px`
    centre.classList.toggle('is-small', isSmall)
    centre.dataset.tone = tone
    if (isMoving) wake()
  }
  const wake = () => { if (!frame) frame = requestAnimationFrame(tick) }
  const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(wake)
  watch?.observe(host)
  document.fonts?.ready.then(wake)

  return {
    update(next) {
      state = next
      if (count.textContent !== next.count) count.textContent = next.count
      if (unit.textContent !== next.unit) unit.textContent = next.unit
      if (!frame) last = performance.now()
      wake()
    },
    destroy() {
      cancelAnimationFrame(frame)
      watch?.disconnect()
      host.replaceChildren()
    },
  }
}

/**
 * The picture of <uep-village-drive>: a desert road past a site's villages, each
 * with its clay houses and its tower, and the drive test car. Drawn to the
 * width it gets; the colours are in villageDrive.css.js, for day and for night.
 */
export const HEIGHT = 300
const GROUND = 214
/** How much of its width a village takes on each side of its stop. */
const HALF_TOWN = 84

const round = (v) => Math.round(v * 10) / 10
export const roadY = (x) => 244 + 6 * Math.sin(x / 130)

/** Where the villages stand, for `count` of them on a road `width` long. */
export function stopsOf(width, count) {
  const spacing = (width * 0.88) / Math.max(count, 1)
  const scale = Math.max(0.46, Math.min(1.12, spacing / 190))
  return { scale, half: HALF_TOWN * scale * 0.8, at: Array.from({ length: count }, (_, i) => width * 0.08 + spacing * (i + 0.66)) }
}

function ridge(width, base, tall, step, seed) {
  const points = Array.from({ length: Math.ceil(width / step) + 2 }, (_, i) => [i * step, base - tall * (0.45 + 0.55 * Math.abs(Math.sin(i * 1.7 + seed) * Math.cos(i * 0.6 + seed * 2)))])
  const line = points.map(([x, y], i) => (i ? `S${round(x - step / 2.4)} ${round(y)} ${round(x)} ${round(y)}` : `M${x} ${round(y)}`)).join('')
  return `${line}V${HEIGHT}H0Z`
}

const arch = (x, y, w, h) => `<path class="gap" d="M${x} ${y}v${-h + w / 2}a${w / 2} ${w / 2} 0 0 1 ${w} 0v${h - w / 2}z"/>`
const cypress = (x, h) => `<path class="leaf" d="M${x} 0C${x - 8} ${-h * 0.3} ${x - 6} ${-h * 0.75} ${x} ${-h}C${x + 6} ${-h * 0.75} ${x + 8} ${-h * 0.3} ${x} 0Z"/>`
const palm = (x, h) => `<path class="trunk" d="M${x} 0Q${x + 4} ${-h / 2} ${x + 1} ${-h}"/><g class="leaf-line" transform="translate(${x + 1} ${-h})"><path d="M0 0Q-9-9-17-1M0 0Q-6-13-13-12M0 0Q9-9 17-1M0 0Q6-13 13-12M0 0Q0-9 1-15"/></g>`
const dome = (x) => `<path class="wall" d="M${x} 0v-20a18 18 0 0 1 36 0V0z"/><path class="shade" d="M${x + 22} 0v-37.500a18 18 0 0 1 14 17.500V0z"/>${arch(x + 9, 0, 10, 15)}`
const flat = (x) => `<path class="wall" d="M${x} 0v-34h46V0z"/><path class="shade" d="M${x + 34} 0v-34h12V0z"/><path class="wall" d="M${x - 2}-34h50v-5h-50z"/>${arch(x + 5, 0, 10, 17)}<path class="gap" d="M${x + 21}-24h8v9h-8z"/>`
const windTower = (x) => `<path class="wall" d="M${x} 0v-58h17V0z"/><path class="shade" d="M${x + 11} 0v-58h6V0z"/><path class="wall" d="M${x - 2}-58h21v-4h-21z"/><path class="slit" d="M${x + 3}-53v14M${x + 7}-53v14M${x + 11}-53v14"/>`
const mast = '<g class="mast"><path d="M-9 0L-2.500-84M9 0L2.500-84M-8-12L6.900-27M8-12L-6.900-27M-6.900-27L5.700-43M6.900-27L-5.700-43M-5.700-43L4.500-58M5.700-43L-4.500-58M-4.500-58L3-74M4.500-58L-3-74"/><path class="plate" d="M-9-82v17M9-82v17M-5-68h10M-5-78h10"/></g>'

const PLANS = [
  () => `${cypress(-74, 34)}${windTower(-62)}${flat(-42)}${dome(6)}${palm(74, 40)}`,
  () => `${palm(-72, 44)}${dome(-62)}${flat(-22)}${cypress(28, 40)}${cypress(37, 30)}${dome(-26 + 66)}`,
  () => `${dome(-76)}${cypress(-34, 38)}${flat(-26)}${windTower(24)}${palm(66, 36)}`,
]

const townSvg = (x, i, scale) => `
  <g class="town" data-town="${i}" transform="translate(${round(x)} ${GROUND}) scale(${round(scale * 100) / 100})">
    <ellipse class="mound" cx="0" cy="3" rx="96" ry="9"/>
    <g transform="translate(${i % 2 ? -52 : 52} 0)"><g class="waves"><circle r="16" cy="-86"/><circle r="28" cy="-86"/><circle r="40" cy="-86"/></g>${mast}
      <circle class="lamp" cy="-88" r="4.500"/><circle class="ring-off" cy="-88" r="13"/><circle class="ring" cy="-88" r="13" pathLength="1" transform="rotate(-90 0 -88)"/>
      <g class="badge" transform="translate(0 -88)"><g><circle r="15"/><path class="yes" d="M-6 .5l4.300 4.300L6.500-4.500"/><path class="no" d="M-5-5L5 5M5-5L-5 5"/></g></g></g>
    ${PLANS[i % PLANS.length]()}
  </g>`

const car = `<g class="car"><g class="face"><ellipse class="under" cx="2" cy="1" rx="44" ry="4"/>
  <g class="dust"><circle cx="-46" cy="-4" r="5"/><circle cx="-56" cy="-8" r="7"/><circle cx="-68" cy="-5" r="5"/></g>
  <g class="body"><path fill="none" stroke="#1d1d1f" stroke-width="2" d="M-6-44v-15M8-44v-10M-14-44h28"/><circle cx="-6" cy="-61" r="2.600" fill="#3fe0a0"/><circle cx="8" cy="-56" r="2.200" fill="#ff6b61"/>
  <path fill="#fff" d="M-36-9v-12q0-4 5-5l9-1 8-13q2-3 6-3h22q4 0 7 4l8 11 8 3q4 2 4 7v9z"/>
  <path fill="#33475b" d="M-17-27l6.500-10q1-1.500 3-1.500H1V-27zM5-27v-11.500h9q2 0 3.500 2l7 9.500z"/><path fill="#ffcb05" d="M-36-19h77v5h-77z"/><path fill="#fff4b0" d="M36-22h5v5h-5z"/><path fill="#ff6b61" d="M-36-23h4v5h-4z"/></g>
  ${[-19, 23].map((x) => `<g transform="translate(${x} -8)"><circle r="8.500" fill="#1d1d1f"/><g class="wheel"><circle r="4" fill="#d9d9d6"/><path stroke="#1d1d1f" stroke-width="1.500" d="M-4 0h8M0-4v8"/></g></g>`).join('')}</g></g>`

export function sceneSvg(width, count) {
  const { at, scale } = stopsOf(width, count)
  const steps = Math.ceil(width / 20) + 2
  const road = Array.from({ length: steps }, (_, i) => `${i ? 'L' : 'M'}${i * 20 - 20} ${round(roadY(i * 20 - 20))}`).join('')
  const stars = Array.from({ length: 46 }, (_, i) => `<circle cx="${round((i * 137.5) % width)}" cy="${round((i * 53.7) % 120)}" r="${i % 5 ? 0.9 : 1.6}"/>`).join('')
  const bushes = Array.from({ length: Math.round(width / 85) }, (_, i) => `<path transform="translate(${round((i * 97 + 30) % width)} ${i % 2 ? 283 : 291})" d="M-9 0Q-7-7-3-3Q0-11 3-3Q7-7 9 0Z"/>`).join('')
  const lights = Array.from({ length: 16 }, (_, i) => `<path style="animation-delay:${(i * 173) % 1300}ms" transform="translate(${round(width * (0.06 + (i * 0.618) % 0.9))} ${GROUND - 20})" d="M-4 0h8l2-11q-6-5-12 0z"/>`).join('')
  return `<svg viewBox="0 0 ${round(width)} ${HEIGHT}" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs><linearGradient id="day" x2="0" y2="1"><stop stop-color="#ffd23a"/><stop offset=".75" stop-color="#fff1b8"/></linearGradient><linearGradient id="night" x2="0" y2="1"><stop stop-color="#11183a"/><stop offset=".8" stop-color="#4a4a8c"/></linearGradient>
    <clipPath id="driven"><rect class="driven" x="-30" y="0" width="0" height="${HEIGHT}"/></clipPath></defs>
    <rect width="${width}" height="${HEIGHT}" fill="url(#day)"/><rect class="night" width="${width}" height="${HEIGHT}" fill="url(#night)"/><g class="stars">${stars}</g>
    <circle class="sun" cx="${round(width * 0.63)}" cy="62" r="27"/>
    <g class="clouds"><path transform="translate(${round(width * 0.5)} 56)" d="M0 0h74q8-13-7-17-5-15-22-10-14-13-27 2-20-2-18 25z"/><path transform="translate(${round(width * 0.9)} 96) scale(.7)" d="M0 0h74q8-13-7-17-5-15-22-10-14-13-27 2-20-2-18 25z"/></g>
    <path class="far" d="${ridge(width, 206, 96, 130, 1)}"/><path class="near" d="${ridge(width, 214, 48, 90, 4)}"/>
    <rect class="ground" y="${GROUND - 3}" width="${width}" height="${HEIGHT}"/>
    ${at.map((x, i) => townSvg(x, i, scale)).join('')}
    <g class="lights">${lights}</g>
    <path class="road" d="${road}"/><path class="lane" d="${road}"/><g clip-path="url(#driven)"><path class="trail" d="${road}"/></g>
    ${car}<g class="bushes">${bushes}</g></svg>`
}

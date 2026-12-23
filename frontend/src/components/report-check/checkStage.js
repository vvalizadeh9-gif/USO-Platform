import { formatBytes, formatNumber } from '../../lib/numbers'
import css from './checkStage.css.js'

/**
 * <uep-check-stage>: a report on its way to its Resolution 283 result (UEP-85).
 * The upload is a drive test car on its round, with the percentage inside;
 * then a second round, on which every criterion gets its tick or its cross.
 *
 * A web component without a framework, so any page can use it:
 *   stage.data = { items: [{ id, run, village, technologies, state, name, size, sent, secondsLeft, check, error }] }
 *   stage.open() and stage.close(); it fires `stage-close` and `stage-replace` ({ detail: { id } }).
 * A new `run` plays the item again. The server checks all criteria at once;
 * the ticks are its answer, shown one after the other.
 */
const LOOP = 'M200 34C286 24 352 66 360 148C366 214 376 262 332 320C292 370 236 354 190 364C128 376 66 354 44 292C26 240 50 200 40 150C30 82 110 44 200 34Z'
const STEP_MS = 340
const HOLD_MS = 1500
const SPOKEN_EVERY_MS = 10000
const NAMES = { '2G': ['2G signal level', '2G signal quality'] }
for (const tech of ['3G', '4G']) NAMES[tech] = [`${tech} signal level`, `${tech} signal quality`, `${tech} download, average`, `${tech} download, minimum`, `${tech} upload, average`]

const clamp = (v) => Math.min(1, Math.max(0, v))
const unit = (value, name) => (name === '%' ? `${formatNumber(value)}%` : `${formatNumber(value)} ${name}`)
const failedOf = (check) => check.total - check.passed
const leftText = (s) => (!Number.isFinite(s) ? '' : s < 60 ? `${Math.max(1, Math.round(s))} s left` : `${Math.round(s / 60)} min left`)
const isStill = () => document.documentElement.dataset.uepMotion === 'reduce' || Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

const HTML = `
<style>${css}</style>
<dialog aria-labelledby="village" tabindex="-1" autofocus>
  <section class="map">
    <div><h2 id="village" dir="auto"></h2><p class="file" dir="ltr"></p></div>
    <div class="scene">
      <svg viewBox="0 0 400 400" aria-hidden="true">
        <defs><mask id="driven" maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="400"><path class="driven" d="${LOOP}" pathLength="1" fill="none" stroke="#fff" stroke-width="30" stroke-dasharray="0 2"/></mask></defs>
        <g class="contours"></g>
        <circle class="wave" cx="200" cy="200" r="190"/><circle class="wave" cx="200" cy="200" r="190"/><circle class="wave" cx="200" cy="200" r="190"/>
        <path class="road" d="${LOOP}"/><path class="lane" d="${LOOP}"/>
        <path class="trail" d="${LOOP}" mask="url(#driven)"/>
        <g class="legs"></g>
        <g class="car"><rect x="-17" y="-9.5" width="34" height="19" rx="7" fill="#fff"/><rect x="-9" y="-7.5" width="6" height="15" rx="2" fill="#1d1d1f"/><rect x="4" y="-7.5" width="6" height="15" rx="2" fill="#1d1d1f"/><circle cx="-13" cy="0" r="2.4" fill="#ff6b61"/><circle cx="15" cy="-5.5" r="1.8" fill="#ffd84a"/><circle cx="15" cy="5.5" r="1.8" fill="#ffd84a"/></g>
      </svg>
      <div class="mid">
        <span class="count"><b></b><small></small></span>
        <svg class="seal" viewBox="0 0 104 104" aria-hidden="true"><circle cx="52" cy="52" r="50"/><path class="yes" pathLength="1" d="M31 54l15 15 28-32"/><path class="no" pathLength="1" d="M36 36l32 32M68 36L36 68"/></svg>
        <p class="words"></p>
      </div>
    </div>
  </section>
  <section class="side">
    <header><div><h2>Resolution 283</h2><p class="state"></p></div><button type="button" class="hide">Hide</button></header>
    <ol class="list"></ol>
    <footer><div class="towns"></div><div class="acts"><button type="button" class="replace">Replace file</button><button type="button" class="main done">Done</button></div></footer>
  </section>
  <span class="sr" role="status"></span>
</dialog>`

const contours = Array.from({ length: 5 }, (_, i) => `<path class="contour" d="${LOOP}" transform="translate(200 200) rotate(${i * 9}) scale(${1.3 + i * 0.24}) translate(-200 -200)"/>`).join('')

class CheckStage extends HTMLElement {
  #items = []
  #plays = new Map()
  #shown = null
  #picked = null
  #frame = 0
  #last = 0
  #spokenAt = 0
  #spoken = ''
  #el

  constructor() {
    super()
    const root = this.attachShadow({ mode: 'open' })
    root.innerHTML = HTML
    const $ = (selector) => root.querySelector(selector)
    this.#el = {
      dialog: $('dialog'), map: $('.map'), village: $('#village'), file: $('.file'), road: $('.road'), driven: $('.driven'), legs: $('.legs'), car: $('.car'),
      number: $('.count b'), of: $('.count small'), words: $('.words'), state: $('.state'), list: $('.list'), towns: $('.towns'),
      hide: $('.hide'), replace: $('.replace'), done: $('.done'), status: $('[role=status]'),
    }
    $('.contours').innerHTML = contours
    const { dialog, hide, done, replace } = this.#el
    for (const button of [hide, done]) button.addEventListener('click', () => this.close())
    dialog.addEventListener('close', () => { this.#stop(); this.dispatchEvent(new CustomEvent('stage-close')) })
    replace.addEventListener('click', () => this.dispatchEvent(new CustomEvent('stage-replace', { detail: { id: this.#shown.id } })))
  }

  disconnectedCallback() { this.#stop() }

  set data({ items }) {
    const started = items.find((item) => !this.#plays.has(this.#key(item)))
    this.#items = items
    items.forEach((item) => { if (!this.#plays.has(this.#key(item))) this.#plays.set(this.#key(item), { up: 0, step: 0, held: 0, over: false, seen: false }) })
    if (started) this.#picked = null
    this.#drawTowns()
    this.#start()
  }

  open() {
    const { dialog } = this.#el
    if (dialog.open) return
    if (dialog.showModal) { dialog.showModal(); dialog.focus() }
    else dialog.setAttribute('open', '')
    this.#start()
  }

  close() { if (this.#el.dialog.open) this.#el.dialog.close?.() }

  #key(item) { return `${item.id}:${item.run}` }
  #play(item) { return this.#plays.get(this.#key(item)) }
  #start() {
    if (this.#frame || !this.#el.dialog.open || !this.#items.length) return
    this.#last = performance.now()
    this.#frame = requestAnimationFrame((now) => this.#tick(now))
  }

  #stop() { cancelAnimationFrame(this.#frame); this.#frame = 0 }

  /** The one the person picked, else the first still playing, else the last. */
  #current() {
    return this.#items.find((item) => item.id === this.#picked) ?? this.#items.find((item) => !this.#play(item).seen) ?? this.#items.at(-1)
  }

  #tick(now) {
    const passed = Math.min(now - this.#last, 100)
    this.#last = now
    const still = isStill()
    this.#el.dialog.classList.toggle('is-still', still)
    this.#items.forEach((item) => this.#advance(item, this.#play(item), item === this.#shown, passed, still))
    const item = this.#current()
    if (!item) { this.#frame = 0; return }
    if (this.#shown !== item) this.#mount(item)
    this.#draw(item, this.#play(item), now)
    this.#moveTowns(item)
    const isMoving = this.#items.some((x) => !this.#play(x).seen)
    this.#frame = isMoving ? requestAnimationFrame((next) => this.#tick(next)) : 0
  }

  /** Only the item on show plays its ticks; the others wait for their turn. */
  #advance(item, play, isShown, ms, still) {
    const target = item.state === 'waiting' ? 0 : item.state === 'sending' ? clamp((item.sent ?? 0) / Math.max(item.size, 1)) : 1
    play.up = still || Math.abs(target - play.up) < 0.002 ? target : play.up + (target - play.up) * (1 - Math.exp(-ms / 220))
    if (item.error) play.over = true
    else if (item.check && play.up === 1 && isShown) {
      const all = item.check.criteria.length
      play.step = still ? all : Math.min(all, play.step + ms / STEP_MS)
      play.over = play.step >= all
    }
    if (play.over && isShown && !play.seen) {
      play.held += ms
      play.seen = play.held > HOLD_MS || still
    }
  }

  /** Another item, or the same with news: its names and its list. */
  #mount(item) {
    const old = this.#shown
    this.#shown = item
    if (old && this.#key(old) === this.#key(item) && old.check === item.check) return
    const { village, file, list, legs } = this.#el
    village.textContent = item.village
    file.textContent = item.name
    const rows = item.check?.criteria ?? (item.technologies ?? []).flatMap((tech) => (NAMES[tech] ?? []).map((label) => ({ tech, label })))
    list.replaceChildren(...rows.map((c, i) => {
      const li = document.createElement('li')
      if (i && rows[i - 1].tech !== c.tech) li.className = 'is-next-tech'
      li.innerHTML = '<svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><circle class="ring" cx="12" cy="12" r="11"/><circle class="spin" cx="12" cy="12" r="11"/><path class="glyph yes" pathLength="1" d="M7 12.5l3.4 3.4L17 8.8"/><path class="glyph no" pathLength="1" d="M8 8l8 8M16 8l-8 8"/></svg><span></span><span class="value"><b></b><small></small></span>'
      li.children[1].textContent = c.label
      if (c.limit != null) li.querySelector('small').textContent = `needs ${unit(c.limit, c.unit)}`
      return li
    }))
    list.scrollTop = 0
    const part = 1 / Math.max(rows.length, 1)
    legs.innerHTML = rows.map((_, i) => `<path class="leg" d="${LOOP}" pathLength="1" stroke-dasharray="${part * 0.62} 2" stroke-dashoffset="${-(i + 0.19) * part}"/>`).join('')
  }

  #draw(item, play, now) {
    const { map, number, of, words, state, hide, replace, done } = this.#el
    const { check } = item
    const isChecking = !play.over && play.up === 1
    const isBad = play.over && (Boolean(item.error) || failedOf(check) > 0)
    map.className = `map${isChecking ? ' is-checking' : ''}${play.over ? ` is-end ${isBad ? 'is-red' : 'is-green'}` : ''}`
    if (isChecking) {
      number.textContent = Math.floor(play.step)
      of.textContent = `of ${check?.total ?? this.#el.list.children.length}`
    } else {
      number.textContent = Math.floor(play.up * 100)
      of.textContent = '%'
    }
    words.textContent = this.#wordsOf(item, play, isChecking)
    state.textContent = play.over ? (item.error ? 'Not checked' : `${check.passed} of ${check.total} passed`) : isChecking ? 'Checking each item' : 'Checked as soon as the file arrives'
    this.#drive(isChecking ? play.step / Math.max(check?.criteria.length ?? 1, 1) : play.up, play.up)
    if (check) this.#drawItems(check.criteria, play)
    const isAllOver = this.#items.every((x) => this.#play(x).over)
    hide.hidden = isAllOver
    done.hidden = !isAllOver
    replace.hidden = !isBad
    this.#say(`${item.village}: ${isChecking ? 'checking' : ''} ${play.over ? state.textContent : number.textContent + of.textContent} ${words.textContent}`, play.over, now)
  }

  #wordsOf(item, play, isChecking) {
    if (item.error) return item.error
    if (play.over) return failedOf(item.check) ? `${failedOf(item.check)} of ${item.check.total} failed` : 'All passed'
    if (isChecking) return 'items checked'
    if (item.state === 'waiting') return 'Waiting for its turn'
    return [`${formatBytes(play.up * item.size)} of ${formatBytes(item.size)}`, leftText(item.secondsLeft)].filter(Boolean).join(', ')
  }

  /** The car at `at` (0 to 1) of the round, the samples up to `driven`. */
  #drive(at, driven) {
    const { road, car } = this.#el
    this.#el.driven.setAttribute('stroke-dasharray', `${driven} 2`)
    if (!road.getTotalLength) return
    const length = road.getTotalLength()
    const here = road.getPointAtLength(at * length)
    const next = road.getPointAtLength((at * length + 2) % length)
    car.setAttribute('transform', `translate(${here.x} ${here.y}) rotate(${(Math.atan2(next.y - here.y, next.x - here.x) * 180) / Math.PI})`)
  }

  #drawItems(criteria, play) {
    const { list, legs } = this.#el
    criteria.forEach((c, i) => {
      const li = list.children[i]
      const turn = play.step - i
      const mode = play.up < 1 || (turn <= 0 && !play.over) ? '' : turn < 1 ? 'is-now' : c.ok ? 'is-pass' : 'is-fail'
      const counted = 1 - (1 - clamp(turn)) ** 3
      const value = li.querySelector('b')
      const text = c.value == null ? 'No samples' : unit(counted === 1 || play.over ? c.value : c.unit === '%' ? Math.round(c.value * counted * 10) / 10 : Math.round(c.value * counted), c.unit)
      if (mode && value.textContent !== text) value.textContent = text
      if (li.dataset.mode === mode) return
      li.dataset.mode = mode
      li.classList.remove('is-now', 'is-pass', 'is-fail')
      if (mode) li.classList.add(mode)
      legs.children[i].setAttribute('class', `leg ${mode === 'is-now' ? '' : mode}`)
      if (mode === 'is-now') list.scrollTop = Math.max(0, li.offsetTop - list.offsetTop - list.clientHeight + li.offsetHeight * 2)
    })
  }

  #say(text, isEnd, now) {
    if (text === this.#spoken || (!isEnd && now - this.#spokenAt < SPOKEN_EVERY_MS)) return
    this.#spoken = text
    this.#spokenAt = now
    this.#el.status.textContent = text
  }

  /** One button for each village, when there are several. */
  #drawTowns() {
    const { towns } = this.#el
    towns.hidden = this.#items.length < 2
    const ids = this.#items.map((item) => item.id).join()
    if (towns.dataset.ids === ids) return
    towns.dataset.ids = ids
    towns.replaceChildren(...this.#items.map((item) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle class="part" cx="12" cy="12" r="9" pathLength="1"/></svg><span dir="auto"></span>'
      button.lastChild.textContent = item.village
      button.addEventListener('click', () => {
        this.#picked = item.id
        const play = this.#play(this.#items.find((x) => x.id === item.id))
        play.seen = false
        this.#start()
      })
      return button
    }))
  }

  #moveTowns(current) {
    this.#items.forEach((item, i) => {
      const button = this.#el.towns.children[i]
      const play = this.#play(item)
      button.setAttribute('aria-current', item === current)
      button.className = play.over ? (item.error || failedOf(item.check) ? 'is-red' : 'is-green') : ''
      button.querySelector('.part').setAttribute('stroke-dasharray', `${play.up} 2`)
      button.querySelector('.part').style.strokeDasharray = `${play.up} 2`
    })
  }
}

if (!customElements.get('uep-check-stage')) customElements.define('uep-check-stage', CheckStage)

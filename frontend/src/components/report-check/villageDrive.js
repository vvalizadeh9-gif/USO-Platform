import { formatBytes, formatNumber } from '../../lib/numbers'
import css from './villageDrive.css.js'
import { HEIGHT, roadY, sceneSvg, stopsOf } from './villageScene'

/**
 * <uep-village-drive>: the drive test of a site (UEP-85). A car drives the road
 * past its villages. While a report is uploaded the car is on its way to that
 * village; while it is checked, the village's tower comes alive, and each item
 * of Resolution 283 gets its tick or its cross in the table below.
 *
 * A web component without a framework, so any page can use it:
 *   drive.data = { rows, technologies, editable, night }
 *     row: { id, name, note, run, state, file, size, sent, secondsLeft, check, error, canOpen }
 *     state: none, kept, waiting, sending, checking, green, red, refused, or done for one sent earlier
 *   await drive.play('sent' | 'done' | 'back')  the end of the story
 * Events: drive-pick, drive-remove, drive-open (detail.id) and drive-files (detail.id, detail.files).
 *
 * The server checks all items at once; the ticks are its answer, shown one
 * after the other. A row without `run` was checked before and is told faster.
 */
const STEP_MS = 330
const FAST_STEP_MS = 60
const FIRST_MS = 450
const END_MS = 2900
const SPOKEN_EVERY_MS = 10000
const KEPT_NOTE = 'Passed in the last round'
const ENDS = { sent: ['Sent', 'Waiting for approval'], done: ['DT done', 'Every village passed'], back: ['Sent back', 'The contractor gets it again'] }
const MOVING = ['waiting', 'sending', 'checking']

const item = (tech, name, label, limit, unit) => ({ tech, name, label: `${tech} ${label}`, limit, unit })
const signal = (tech, quality) => [item(tech, 'Level', 'signal level', 97, '%'), item(tech, 'Quality', 'signal quality', quality, '%')]
const speed = (tech, average, share, up) => [item(tech, 'Down', 'download, average', average, 'kbps'), item(tech, 'Min.', 'download, minimum', share, '%'), item(tech, 'Up', 'upload, average', up, 'kbps')]
/** The items in the order the server answers, with the limits it uses. */
const ITEMS = [...signal('2G', 97), ...signal('3G', 90), ...speed('3G', 1500, 98, 256), ...signal('4G', 90), ...speed('4G', 5000, 98, 1000)]

const clamp = (v) => Math.min(1, Math.max(0, v))
const lerp = (a, b, t) => a + (b - a) * t
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2)
const short = (value, unit) => (unit === '%' ? String(Math.round(value * 10) / 10) : String(value >= 1000 ? Math.round(value / 100) / 10 : Math.round(value / 10) / 100))
const full = (value, unit) => (unit === '%' ? `${formatNumber(value)}%` : `${formatNumber(value)} ${unit}`)
const need = (i) => (i.unit === '%' ? `${i.limit}%` : `${short(i.limit, i.unit)} Mb`)
const leftText = (s) => (!Number.isFinite(s) ? '' : s < 60 ? `${Math.max(1, Math.round(s))} s left` : `${Math.round(s / 60)} min left`)
const isStill = () => document.documentElement.dataset.uepMotion === 'reduce' || Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
/** A name in Persian stays in one piece in an English line. */
const apart = (name) => `\u2068${name}\u2069`
const make = (tag, className, text) => {
  const el = document.createElement(tag)
  if (className) el.className = className
  if (text != null) el.textContent = text
  return el
}

const CELL = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle class="o" cx="12" cy="12" r="11"/><circle class="s" cx="12" cy="12" r="11"/><path class="g yes" pathLength="1" d="M7 12.500l3.400 3.400L17 8.800"/><path class="g no" pathLength="1" d="M8 8l8 8M16 8l-8 8"/></svg><span></span>'
const HTML = `<style>${css}</style>
<div class="scene"><div class="art"></div>
  <div class="hud"><svg class="seal" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="25"/><path class="yes" pathLength="1" d="M15 27l8 8 14-16"/><path class="no" pathLength="1" d="M18 18l16 16M34 18L18 34"/></svg><div><b></b><p></p></div></div>
  <div class="names" aria-hidden="true"></div><button type="button" class="add">Add reports</button></div>
<div class="table" tabindex="0" role="region" aria-label="Villages and Resolution 283 items"><table aria-label="Resolution 283 by village"><thead></thead><tbody></tbody></table><p class="left"></p></div>
<span class="sr" role="status"></span>`

class VillageDrive extends HTMLElement {
  #data = { rows: [], technologies: [], editable: false, night: false }
  #plays = new Map()
  #views = new Map()
  #items = []
  #active = null
  #car = { x: 40, way: 1, turned: 0, speed: 0 }
  #driven = 0
  #width = 1000
  #end = null
  #frame = 0
  #last = 0
  #born = 0
  #spoken = { at: 0, text: '' }
  #el
  #svg
  #size

  constructor() {
    super()
    const root = this.attachShadow({ mode: 'open' })
    root.innerHTML = HTML
    const $ = (selector) => root.querySelector(selector)
    this.#el = { scene: $('.scene'), art: $('.art'), seal: $('.seal'), big: $('.hud b'), words: $('.hud p'), names: $('.names'), add: $('.add'), head: $('thead'), body: $('tbody'), left: $('.left'), status: $('[role=status]') }
    this.#el.add.addEventListener('click', () => this.#tell('drive-pick', { id: null }))
  }

  connectedCallback() {
    this.#born = performance.now()
    if (window.ResizeObserver) {
      this.#size = new ResizeObserver(() => this.#fit())
      this.#size.observe(this.#el.scene)
    }
    this.#wake()
  }

  disconnectedCallback() {
    this.#size?.disconnect()
    cancelAnimationFrame(this.#frame)
    this.#frame = 0
    this.#end?.done()
  }

  set data(data) {
    const isNew = data.rows.map((r) => r.id).join() !== this.#data.rows.map((r) => r.id).join() || data.technologies.join() !== this.#data.technologies.join() || !this.#svg
    this.#data = data
    data.rows.forEach((row) => {
      const key = this.#key(row)
      if (!this.#plays.has(key)) this.#plays.set(key, { up: 0, step: 0, from: null, over: row.state === 'none' || (row.state === 'done' && !row.check) })
    })
    if (isNew) this.#build()
    data.rows.forEach((row) => this.#renderRow(row))
    this.#el.add.hidden = !data.editable
    this.#svg?.classList.toggle('is-night', data.night)
    this.#wake()
  }

  /** The end of the story; resolves when it has been told. */
  play(kind) {
    if (isStill() || !this.isConnected) return Promise.resolve()
    return new Promise((resolve) => {
      const timer = setTimeout(() => this.#end?.done(), END_MS)
      this.#end = { kind, from: this.#car.x, ms: 0, done: () => { clearTimeout(timer); this.#end = null; resolve() } }
      this.#svg.classList.add(kind === 'back' ? 'is-dull' : 'is-night')
      this.#svg.classList.toggle('is-party', kind === 'done')
      this.#wake()
    })
  }

  #tell(name, detail) { this.dispatchEvent(new CustomEvent(name, { detail })) }
  #key(row) { return `${row.id}:${row.run ?? row.state === 'none'}` }
  #play(row) { return this.#plays.get(this.#key(row)) }
  /** What each item of a row got: true, false, or null while not known. */
  #answers(row) { return this.#items.map((i) => (row.state === 'kept' ? { ok: true } : row.check?.criteria.find((c) => c.label === i.label) ?? null)) }

  #wake() {
    if (this.#frame || !this.isConnected || !this.#svg) return
    this.#last = performance.now()
    this.#frame = requestAnimationFrame((now) => this.#tick(now))
  }

  #fit() {
    const { clientWidth: w, clientHeight: h } = this.#el.scene
    const width = w && h ? Math.round((HEIGHT * w) / h) : 1000
    if (Math.abs(width - this.#width) < 4) return
    const by = width / this.#width
    this.#car.x *= by
    this.#driven *= by
    this.#width = width
    this.#drawScene()
    this.#wake()
  }

  #drawScene() {
    const { rows } = this.#data
    this.#el.art.innerHTML = sceneSvg(this.#width, rows.length)
    // The words over the scene look at the picture before them for the night.
    this.#svg = this.#el.art.firstElementChild
    this.#el.scene.prepend(this.#svg)
    this.#el.scene.querySelectorAll(':scope > svg').forEach((svg) => svg !== this.#svg && svg.remove())
    this.#svg.classList.toggle('is-night', this.#data.night)
    const { at } = stopsOf(this.#width, rows.length)
    this.#el.names.replaceChildren(...rows.map((row, i) => {
      const name = make('span', '', row.name)
      name.dir = 'auto'
      name.style.left = `${(at[i] / this.#width) * 100}%`
      return name
    }))
  }

  #hiddenHead(name) {
    const th = make('th')
    th.scope = 'col'
    th.append(make('span', 'sr', name))
    return th
  }

  #build() {
    const { rows, technologies } = this.#data
    this.#items = ITEMS.filter((i) => technologies.includes(i.tech))
    this.#drawScene()
    const head = make('tr')
    head.append(this.#hiddenHead('Village'))
    this.#items.forEach((i, n) => {
      const isFirst = this.#items[n - 1]?.tech !== i.tech
      const th = make('th', isFirst ? 'first' : '')
      th.scope = 'col'
      th.title = `${i.label}, needs ${full(i.limit, i.unit)}`
      th.append(make('b', '', isFirst ? i.tech : ''), make('span', '', i.name), make('small', '', need(i)))
      head.append(th)
    })
    head.append(this.#hiddenHead('Report'))
    this.#el.head.replaceChildren(head)
    this.#views.clear()
    this.#el.body.replaceChildren(...rows.flatMap((row) => {
      const tr = make('tr', 'row')
      const note = make('tr', 'note')
      note.hidden = true
      this.#views.set(row.id, { tr, note, mode: '', cells: [] })
      tr.addEventListener('dragover', (e) => { if (this.#data.editable) { e.preventDefault(); tr.classList.add('is-over') } })
      tr.addEventListener('dragleave', () => tr.classList.remove('is-over'))
      tr.addEventListener('drop', (e) => {
        tr.classList.remove('is-over')
        if (!this.#data.editable) return
        e.preventDefault()
        e.stopPropagation()
        this.#tell('drive-files', { id: row.id, files: [...e.dataTransfer.files] })
      })
      return [tr, note]
    }))
  }

  /** One village's row: a way in, its upload, what went wrong, or its items. */
  #renderRow(row) {
    const view = this.#views.get(row.id)
    const play = this.#play(row)
    const isUploading = Boolean(row.run) && play.up < 1 && !row.error
    const mode = row.error ? 'error' : row.state === 'none' ? 'none' : row.state === 'done' && !row.check ? 'old' : isUploading ? 'way' : 'items'
    const full_ = `${this.#key(row)}|${mode}|${row.state}|${row.file ?? ''}|${this.#data.editable}`
    if (view.mode === full_) return
    view.mode = full_
    view.cells = []
    const name = make('th')
    name.scope = 'row'
    const title = make('b', '', row.name)
    title.title = row.name
    name.append(title, make('small', '', row.state === 'kept' ? KEPT_NOTE : row.file ? `${row.file}` : row.note ?? ''))
    title.dir = 'auto'
    title.style.textAlign = 'left'
    const middle = this.#middle(row, mode, view)
    const act = make('td', 'act')
    const button = this.#action(row)
    if (button) act.append(button)
    view.tr.replaceChildren(name, ...middle, act)
    const said = row.check?.warnings ?? []
    view.note.hidden = !said.length || mode !== 'items'
    const td = make('td', '', said.join(' '))
    td.colSpan = this.#items.length + 2
    view.note.replaceChildren(td)
  }

  #middle(row, mode, view) {
    if (mode === 'items') {
      view.cells = this.#items.map((i, n) => {
        const td = make('td', `cell${this.#items[n - 1]?.tech !== i.tech ? ' first' : ''}`)
        td.innerHTML = CELL
        return td
      })
      return view.cells
    }
    const td = make('td', 'first')
    td.colSpan = this.#items.length
    const way = make('div', 'way')
    if (mode === 'way') {
      way.append(make('b'), make('i'), make('small'))
      view.way = way
    } else if (mode === 'none') {
      const add = make('button', 'empty', 'Drop its report here, or choose a file')
      add.type = 'button'
      add.setAttribute('aria-label', `Add file, village ${row.note ?? row.name}`)
      add.addEventListener('click', () => this.#tell('drive-pick', { id: row.id }))
      if (this.#data.editable) way.append(add)
      else way.append(make('span', 'plain', 'No report'))
    } else way.append(make('span', mode === 'error' ? 'wrong' : 'plain', row.error ?? 'Sent before UEP checked Resolution 283'))
    if (mode === 'error') way.firstChild.setAttribute('role', 'alert')
    td.append(way)
    return [td]
  }

  #action(row) {
    const { editable } = this.#data
    const [word, event] = !editable ? (row.canOpen ? ['Open', 'drive-open'] : []) : row.state === 'none' ? []
      : MOVING.includes(row.state) ? ['Stop', 'drive-remove'] : row.state === 'green' ? ['Remove', 'drive-remove'] : ['Replace', 'drive-pick']
    if (!word) return null
    const button = make('button', '', word)
    button.type = 'button'
    button.setAttribute('aria-label', `${word} the report of ${row.name}`)
    button.addEventListener('click', () => this.#tell(event, { id: row.id }))
    return button
  }

  /** On the road now: one that is uploaded or checked, before those that wait. */
  #next() {
    const open = this.#data.rows.filter((row) => !this.#play(row).over)
    return open.find((row) => row.run && row.state !== 'waiting') ?? open.find((row) => !row.run) ?? open[0] ?? null
  }

  #tick(now) {
    this.#frame = 0
    const ms = Math.min(now - this.#last, 100)
    this.#last = now
    const still = isStill()
    this.#el.scene.classList.toggle('is-still', still)
    this.#el.add.hidden = !this.#data.editable || Boolean(this.#end)
    this.#el.body.classList.toggle('is-still', still)
    const isWaiting = !still && now - this.#born < FIRST_MS
    const active = isWaiting ? null : this.#next()
    this.#active = active
    if (active) this.#advance(active, this.#play(active), ms, still)
    if (this.#end) this.#drawEnd(ms)
    this.#data.rows.forEach((row, i) => this.#drawRow(row, i, row === active))
    this.#drawCar(ms)
    this.#drawWords(now)
    const isMoving = isWaiting || this.#end || this.#next() || Math.abs(this.#car.speed) > 0.01
    if (isMoving) this.#frame = requestAnimationFrame((next) => this.#tick(next))
  }

  #advance(row, play, ms, still) {
    const { at, half } = stopsOf(this.#width, this.#data.rows.length)
    const stop = at[this.#data.rows.indexOf(row)]
    play.from ??= this.#car.x
    const isRun = Boolean(row.run)
    const target = !isRun ? 1 : row.state === 'waiting' ? 0 : row.state === 'sending' ? clamp((row.sent ?? 0) / Math.max(row.size, 1)) : 1
    play.up = still || !isRun || Math.abs(target - play.up) < 0.002 ? target : lerp(play.up, target, 1 - Math.exp(-ms / 240))
    const all = this.#items.length
    const isKnown = row.check || row.state === 'kept'
    if (row.error) play.over = true
    else if (isKnown && play.up === 1) {
      play.step = still ? all : Math.min(all, play.step + ms / (isRun ? STEP_MS : FAST_STEP_MS))
      play.over = play.step >= all
    }
    const by = play.step / all
    this.#car.goal = isRun ? (play.up < 1 ? lerp(play.from, stop - half, play.up) : lerp(stop - half, stop + half, by)) : lerp(play.from, stop + half, ease(by))
  }

  #drawRow(row, i, isNow) {
    const play = this.#play(row)
    this.#renderRow(row)
    const view = this.#views.get(row.id)
    view.tr.classList.toggle('is-now', isNow && Boolean(row.run))
    this.#el.names.children[i]?.classList.toggle('is-now', isNow)
    if (view.mode.includes('|way|')) {
      const [percent, bar, words] = view.way.children
      percent.textContent = `${Math.floor(play.up * 100)}%`
      bar.style.setProperty('--up', play.up)
      words.textContent = this.#sizeWords(row, play)
    }
    const answers = this.#answers(row)
    view.cells.forEach((td, n) => this.#drawCell(td, this.#items[n], answers[n], play.step - n, play.over))
    const isBad = play.over && (Boolean(row.error) || row.check?.status === 'red')
    const isGood = play.over && !isBad && (row.check?.status === 'green' || row.state === 'kept')
    const isTested = isNow && play.up === 1 && !play.over
    const town = this.#svg.querySelector(`[data-town="${i}"]`)
    town.setAttribute('class', `town${isTested ? ' is-tested' : isGood ? ' is-good' : isBad ? ' is-bad is-off' : ' is-off'}`)
    town.querySelector('.ring').style.strokeDasharray = `${play.step / Math.max(this.#items.length, 1)} 2`
  }

  #drawCell(td, i, answer, turn, isOver) {
    const mode = !answer || (turn <= 0 && !isOver) ? '' : turn < 1 && !isOver ? 'is-now' : answer.ok ? 'is-pass' : 'is-fail'
    const isDone = isOver || turn >= 1
    if (td.dataset.mode === mode && (mode !== 'is-now')) return
    const said = td.lastChild
    if (mode && answer.value != null) said.textContent = short(isDone ? answer.value : answer.value * (1 - (1 - clamp(turn)) ** 3), i.unit)
    else if (mode && 'value' in answer) said.textContent = 'none'
    if (td.dataset.mode === mode) return
    td.dataset.mode = mode
    td.classList.remove('is-now', 'is-pass', 'is-fail')
    if (mode) td.classList.add(mode)
    if (isDone && mode) {
      const words = `${i.label}: ${answer.ok ? 'passed' : 'failed'}${answer.value != null ? `, ${full(answer.value, i.unit)}` : ''}, needs ${full(i.limit, i.unit)}`
      td.title = answer.note ? `${words}. ${answer.note}` : words
      td.setAttribute('aria-label', words)
    }
  }

  #drawCar(ms) {
    const car = this.#car
    const goal = car.goal ?? car.x
    const before = car.x
    // The road under it is smooth even when the network is not.
    car.x = isStill() ? goal : lerp(car.x, goal, 1 - Math.exp(-ms / 130))
    if (Math.abs(goal - car.x) < 0.15) car.x = goal
    car.speed = car.x - before
    if (Math.abs(car.speed) > 0.06) car.way = car.speed > 0 ? 1 : -1
    car.turned += (car.speed / 8.5) * (180 / Math.PI)
    this.#driven = Math.max(this.#driven, car.x)
    const slope = Math.atan2(roadY(car.x + 4) - roadY(car.x - 4), 8) * (180 / Math.PI)
    const el = this.#svg.querySelector('.car')
    el.setAttribute('transform', `translate(${car.x} ${roadY(car.x) + 6}) rotate(${slope}) scale(.98)`)
    el.classList.toggle('is-moving', Math.abs(car.speed) > 0.12)
    el.firstElementChild.setAttribute('transform', `scale(${car.way} 1)`)
    el.querySelectorAll('.wheel').forEach((wheel) => wheel.setAttribute('transform', `rotate(${Math.abs(car.turned)})`))
    this.#svg.querySelector('.driven').setAttribute('width', Math.max(0, this.#driven + 8))
  }

  #drawEnd(ms) {
    const end = this.#end
    end.ms += ms
    const by = clamp((end.ms - 250) / 1900)
    this.#car.goal = lerp(end.from, end.kind === 'back' ? -90 : this.#width + 90, by * by)
  }

  #sizeWords(row, play) {
    if (row.state === 'waiting') return `Waiting, ${formatBytes(row.size)}`
    return [`${formatBytes(play.up * row.size)} of ${formatBytes(row.size)}`, leftText(row.secondsLeft)].filter(Boolean).join(', ')
  }

  /** The big number over the road, and one line under it. */
  #words() {
    const { rows, editable, night } = this.#data
    if (this.#end) return [...ENDS[this.#end.kind], this.#end.kind === 'back' ? 'bad' : 'good']
    const row = this.#active
    if (row?.run) {
      const play = this.#play(row)
      if (play.up < 1) return [`${Math.floor(play.up * 100)}%`, `${apart(row.name)}, ${this.#sizeWords(row, play)}`]
      return [`${Math.floor(play.step)} of ${this.#items.length}`, `Checking ${apart(row.name)}`]
    }
    const told = rows.map((r) => ({ r, play: this.#play(r), answers: this.#answers(r) })).filter(({ r, play }) => play.over ? r.check || r.state === 'kept' : play.step > 0)
    const passed = told.reduce((sum, { answers, play }) => sum + answers.filter((a, n) => a?.ok && (play.over || n < play.step)).length, 0)
    const failed = told.reduce((sum, { answers, play }) => sum + answers.filter((a) => a && !a.ok && play.over).length, 0)
    const all = rows.length * this.#items.length
    const refused = rows.find((r) => r.error)
    if (failed) return [`${failed} failed`, 'Fix it and upload again', 'bad']
    if (refused) return ['Not accepted', apart(refused.name), 'bad']
    if (!told.length && editable) return [`${rows.length} ${rows.length === 1 ? 'village' : 'villages'}`, 'Drop all reports here. The Excel report or its ZIP, 50 MB']
    const isAll = passed === all && !row
    return [`${passed} of ${all}`, isAll ? (night ? 'items passed. Waiting for approval' : 'items passed') : 'items passed', isAll ? 'good' : undefined]
  }

  #drawWords(now) {
    const { big, words, seal, status, left } = this.#el
    const [number, line, tone] = this.#words()
    if (big.textContent !== number) big.textContent = number
    if (words.textContent !== line) words.textContent = line
    seal.classList.toggle('is-on', Boolean(tone))
    seal.classList.toggle('is-bad', tone === 'bad')
    const missing = this.#data.rows.find((r) => r.check)?.check.missing ?? []
    left.textContent = missing.length ? `Not in the reports: ${missing.join(', ')}.` : ''
    const text = `${number} ${line}`
    if (text === this.#spoken.text || (!tone && now - this.#spoken.at < SPOKEN_EVERY_MS)) return
    this.#spoken = { at: now, text }
    status.textContent = text
  }
}

if (!customElements.get('uep-village-drive')) customElements.define('uep-village-drive', VillageDrive)

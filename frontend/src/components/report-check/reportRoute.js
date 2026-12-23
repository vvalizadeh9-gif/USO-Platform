import { formatBytes } from '../../lib/numbers'
import css from './reportRoute.css.js'
import { WORDS } from './reportRouteWords'

/**
 * <uep-report-route>: the drive test reports of a site and their Resolution 283
 * result (UEP-85). Its villages are the stops of a route. The items of the
 * chosen village, or the lowest of all villages, are bars around their limit.
 *
 * A web component without a framework, so any page can use it:
 *   route.data = { rows, technologies, editable, stage, canDownload, words }
 *     row: { id, name, note, run, state, file, size, sent, secondsLeft, check, error, canRetry, canOpen }
 *     state: none, kept, waiting, sending, checking, green, red, refused, or done for one sent earlier
 *     stage: open, leaving (it is being sent), sent or review
 * Events: route-pick, route-remove, route-open, route-retry (detail.id), route-files (detail.id, detail.files), route-download.
 *
 * The server checks all items at once. A new upload shows its answer item by
 * item within a second; nothing waits for the motion, and none of it repeats.
 */
const STEP_MS = 80
const SPOKEN_EVERY_MS = 10000
const ALL = 'all'
/** Where every bar has its limit. */
const LIMIT_AT = 0.6

const item = (tech, word, label, limit, unit) => ({ tech, word, label: `${tech} ${label}`, limit, unit })
const signal = (tech, quality) => [item(tech, 'level', 'signal level', 97, '%'), item(tech, 'quality', 'signal quality', quality, '%')]
const speed = (tech, average, share, up) => [item(tech, 'down', 'download, average', average, 'kbps'), item(tech, tech === '3G' ? 'least3' : 'least4', 'download, minimum', share, '%'), item(tech, 'up', 'upload, average', up, 'kbps')]
/** The items in the order the server answers, with the limits it uses. */
const ITEMS = [...signal('2G', 97), ...signal('3G', 90), ...speed('3G', 1500, 98, 256), ...signal('4G', 90), ...speed('4G', 5000, 98, 1000)]

const clamp = (v) => Math.min(1, Math.max(0, v))
/** Never rounded up: 96.996% must not read as the 97% it missed. */
const cut = (value) => (Math.floor(value * 100 + 1e-6) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })
const shown = (value, unit) => (unit === '%' ? `${cut(value)}%` : `${value < 1000 ? (value / 1000).toFixed(3) : cut(value / 1000)} Mbps`)
/** How far a bar goes. A share has little room above its limit and a speed has
 * a lot, so each has its own scale; the limit is at the same place on both. */
const reach = (value, { limit, unit }) => {
  if (value == null) return 0.04
  const above = unit === '%' ? (value - limit) / (100 - limit) : (value / limit - 1) / 4
  return Math.max(0.04, clamp(unit !== '%' && value < limit ? LIMIT_AT * (value / limit) : LIMIT_AT + (1 - LIMIT_AT) * above))
}
/** A name in Persian stays in one piece in an English line. */
const apart = (name) => `\u2068${name}\u2069`
const isStill = () => document.documentElement.dataset.uepMotion === 'reduce' || Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
const make = (tag, className, text) => {
  const el = document.createElement(tag)
  if (className) el.className = className
  if (text != null) el.textContent = text
  return el
}
const button = (text, onClick, label) => {
  const el = make('button', '', text)
  el.type = 'button'
  if (label) el.setAttribute('aria-label', label)
  el.addEventListener('click', onClick)
  return el
}
const setText = (el, text) => { if (el.textContent !== text) el.textContent = text }
const when = (iso) => (iso ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' }).format(new Date(iso)) : '')

const STOP = '<svg class="stop" viewBox="0 0 22 22" aria-hidden="true"><circle class="o" cx="11" cy="11" r="10"/><path class="yes" d="M6.5 11.5l3 3 6-6.5"/><path class="no" d="M7.5 7.5l7 7M14.5 7.5l-7 7"/></svg>'
const VAN = '<svg class="van" viewBox="0 0 30 16" aria-hidden="true"><rect x="1" y="1" width="28" height="14" rx="5" fill="#ffcb05" stroke="#1d1d1f" stroke-width="2"/><path fill="#1d1d1f" d="M19 4h3.500v8H19zM7 4h3v8H7z"/></svg>'
const DOT = '<svg class="dot" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7.25"/><path class="yes" d="M4.5 8.300l2.4 2.4 4.6-5"/><path class="no" d="M5.3 5.300l5.4 5.400M10.7 5.300l-5.4 5.4"/></svg>'
const HTML = `<style>${css}</style>
<div class="band"><span class="seal" aria-hidden="true"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="21"/><circle class="ring" cx="24" cy="24" r="21" pathLength="1"/><path class="yes" pathLength="1" d="M15 25l6.5 6.500L34 17.5"/><path class="no" pathLength="1" d="M17 17l14 14M31 17L17 31"/></svg><span></span></span><div><h3></h3><p></p></div><button type="button" class="download"></button><button type="button" class="add"></button></div>
<div class="route" role="group"></div>
<div class="board" role="group"><div class="cards"></div></div>
<section class="about" hidden></section>
<span class="sr" role="status"></span>`

class ReportRoute extends HTMLElement {
  #data = { rows: [], technologies: [], editable: false, stage: 'open', canDownload: false }
  #words = WORDS
  #plays = new Map()
  #items = []
  /** The village the person opened; without one the page follows the work. */
  #picked = null
  #stops = new Map()
  #cells = []
  #facts
  #drawn = { route: '', board: '', facts: '' }
  #frame = 0
  #last = 0
  #spoken = { at: 0, text: '' }
  #el

  constructor() {
    super()
    const root = this.attachShadow({ mode: 'open' })
    root.innerHTML = HTML
    const $ = (selector) => root.querySelector(selector)
    this.#el = { band: $('.band'), seal: $('.seal'), percent: $('.seal span'), title: $('h3'), line: $('.band p'), add: $('.add'), download: $('.download'), route: $('.route'), board: $('.board'), cards: $('.cards'), about: $('.about'), status: $('[role=status]') }
    this.#el.add.addEventListener('click', () => this.#tell('route-pick', { id: null }))
    this.#el.download.addEventListener('click', () => this.#tell('route-download'))
    this.#el.about.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.#closeAbout() })
  }

  disconnectedCallback() {
    cancelAnimationFrame(this.#frame)
    this.#frame = 0
  }

  connectedCallback() { this.#wake() }

  set data(data) {
    const isOther = data.rows.length !== this.#data.rows.length || data.rows.some((row, n) => row.id !== this.#data.rows[n].id)
    this.#data = data
    this.#words = { ...WORDS, ...data.words }
    this.#items = ITEMS.filter((i) => data.technologies.includes(i.tech))
    if (isOther) this.#follow()
    data.rows.forEach((row) => {
      if (this.#plays.has(this.#key(row))) return
      // Only an upload of now is played; what was checked before is simply there.
      this.#plays.set(this.#key(row), row.run ? { up: 0, step: 0, over: false } : { up: 1, step: this.#items.length, over: true })
      if (row.run) this.#follow()
    })
    this.#draw()
    this.#wake()
  }

  #follow() {
    this.#picked = null
    this.#el.about.hidden = true
  }

  #tell(name, detail) { this.dispatchEvent(new CustomEvent(name, { detail })) }
  #key(row) { return `${row.id}:${row.run ?? 0}` }
  #play(row) { return this.#plays.get(this.#key(row)) }
  #answers(row) { return this.#items.map((i) => (row.state === 'kept' ? { ok: true } : row.check?.criteria.find((c) => c.label === i.label) ?? null)) }
  #labelOf(i) { return `${i.tech} ${this.#words.long[i.word]}` }
  #isBad(row) { return this.#play(row).over && (Boolean(row.error) || row.check?.status === 'red') }
  #isGood(row) { return this.#play(row).over && !row.error && (row.check?.status === 'green' || row.state === 'kept') }
  #busy() {
    const open = this.#data.rows.filter((row) => !this.#play(row).over)
    return open.find((row) => row.state !== 'waiting') ?? open[0]
  }

  /** The row that is shown, or none for all villages together. */
  #chosen() {
    const { rows } = this.#data
    if (rows.length === 1) return rows[0]
    if (this.#picked != null) return rows.find((row) => row.id === this.#picked)
    return this.#busy() ?? rows.find((row) => this.#isBad(row))
  }

  #wake() {
    if (this.#frame || !this.isConnected) return
    this.#last = performance.now()
    this.#frame = requestAnimationFrame((now) => this.#tick(now))
  }

  #tick(now) {
    this.#frame = 0
    const ms = Math.min(now - this.#last, 100)
    this.#last = now
    const still = isStill()
    Object.values(this.#el).forEach((el) => el.classList.toggle('is-still', still))
    this.#data.rows.forEach((row) => this.#advance(row, this.#play(row), ms, still))
    this.#draw()
    this.#say(now)
    if (this.#data.rows.some((row) => !this.#play(row).over && row.state !== 'waiting')) this.#frame = requestAnimationFrame((next) => this.#tick(next))
  }

  #advance(row, play, ms, still) {
    if (play.over) return
    const target = row.state === 'waiting' ? 0 : row.state === 'sending' ? clamp((row.sent ?? 0) / Math.max(row.size, 1)) : 1
    // Even when the network is not.
    play.up = still || Math.abs(target - play.up) < 0.003 ? target : play.up + (target - play.up) * (1 - Math.exp(-ms / 160))
    if (row.error) play.over = true
    else if (row.check && play.up === 1) {
      const all = this.#items.length
      play.step = still ? all : Math.min(all, play.step + ms / STEP_MS)
      play.over = play.step >= all
    }
  }

  #draw() {
    if (!this.#items.length) return
    const row = this.#chosen()
    this.#drawBand()
    this.#drawRoute(row)
    this.#drawBoard(row)
    this.#drawFacts(row)
  }

  // The band: the answer first, in one line.

  #drawBand() {
    const { band, seal, percent, title, line, add, download } = this.#el
    const { big, small, tone, up } = this.#summary()
    setText(title, big)
    setText(line, small)
    line.title = small
    band.className = `band${tone ? ` is-${tone}` : ''}${isStill() ? ' is-still' : ''}`
    seal.hidden = !tone && up == null
    seal.style.setProperty('--up', up ?? 0)
    seal.style.setProperty('--on', up ? 1 : 0)
    setText(percent, up == null ? '' : `${Math.floor(up * 100)}%`)
    setText(add, this.#words.addReports)
    setText(download, this.#words.download)
    add.hidden = !this.#data.editable
    download.hidden = !this.#data.canDownload
  }

  #summary() {
    const w = this.#words
    const { rows } = this.#data
    const each = this.#items.length
    const busy = this.#busy()
    if (busy) {
      const play = this.#play(busy)
      if (play.up === 1) return { big: w.checkingNow(apart(busy.name)), small: w.itemsChecked(Math.floor(play.step), each), up: 1 }
      const left = this.#left(busy)
      return { big: w.uploadingNow(apart(busy.name)), small: [w.of(formatBytes(play.up * busy.size).replace(/ MB$/, ''), formatBytes(busy.size)), left].filter(Boolean).join(', '), up: play.up }
    }
    const good = rows.filter((row) => this.#isGood(row)).length
    const failures = this.#failures()
    if (failures.length) {
      const failed = rows.reduce((sum, row) => sum + this.#answers(row).filter((a) => a && !a.ok).length, 0)
      const [name, text] = failures[0]
      return { big: failed ? w.failed(failed) : w.refused, small: `${apart(name)}: ${text}${failures.length > 1 ? w.andMore(failures.length - 1) : ''}`, tone: 'bad' }
    }
    if (!good && this.#data.editable) return { big: w.nothingYet(rows.length), small: w.howTo }
    const small = w.villagesPassed(good, rows.length)
    return good === rows.length ? { big: w.allPassed(good * each), small, tone: 'good' } : { big: w.passed(good * each, rows.length * each), small }
  }

  #left(row) {
    if (row.state === 'waiting') return this.#words.waiting
    if (!Number.isFinite(row.secondsLeft)) return ''
    return row.secondsLeft < 60 ? this.#words.secondsLeft(Math.max(1, Math.round(row.secondsLeft))) : this.#words.minutesLeft(Math.round(row.secondsLeft / 60))
  }

  #failures() {
    const w = this.#words
    return this.#data.rows.filter((row) => this.#isBad(row)).flatMap((row) => {
      if (row.error) return [[row.name, row.error]]
      return this.#answers(row).flatMap((a, n) => {
        const i = this.#items[n]
        return a && !a.ok ? [[row.name, w.isNot(this.#labelOf(i), a.value == null ? w.noSamples : shown(a.value, i.unit), shown(i.limit, i.unit))]] : []
      })
    })
  }

  // The route: a stop for each village.

  #drawRoute(chosen) {
    const { rows, stage, editable } = this.#data
    const drawn = JSON.stringify([rows.map((row) => [row.id, row.name]), stage, editable])
    if (drawn !== this.#drawn.route) {
      this.#drawn.route = drawn
      this.#renderRoute()
    }
    const moving = this.#busy()
    const every = this.#stops.get(ALL)
    every?.setAttribute('aria-pressed', String(!chosen))
    every?.style.setProperty('--at', rows[0] === moving ? this.#play(rows[0]).up > 0 ? 1 : 0 : this.#isGood(rows[0]) || this.#isBad(rows[0]) ? 1 : 0)
    rows.forEach((row) => {
      const play = this.#play(row)
      const stop = this.#stops.get(row.id)
      const isBusy = row === moving && row.state !== 'waiting'
      const state = this.#isGood(row) ? ' is-good' : this.#isBad(row) ? ' is-bad' : isBusy ? ' is-busy' : ''
      stop.className = `town${state}`
      stop.setAttribute('aria-pressed', String(row === chosen))
      stop.style.setProperty('--at', isBusy ? play.up / 2 + play.step / this.#items.length / 2 : this.#isGood(row) ? 1 : this.#isBad(row) ? 0.5 : 0)
      stop.querySelector('.van').style.display = isBusy ? '' : 'none'
      setText(stop.querySelector('.under'), this.#under(row, play))
    })
  }

  /** Under a stop only what its mark does not say already. */
  #under(row, play) {
    const w = this.#words
    if (!play.over) return row.state === 'waiting' ? w.waiting : play.up < 1 ? `${Math.floor(play.up * 100)}%` : w.checking
    if (row.check?.status === 'red') return w.of(row.check.passed, row.check.total)
    return row.state === 'done' && !row.check ? w.notChecked : ''
  }

  #renderRoute() {
    const { rows, stage, editable } = this.#data
    const w = this.#words
    const isOpen = stage === 'open' || stage === 'leaving'
    const stop = (tag, className, name, under, marks) => {
      const el = make(tag, className)
      const rail = make('span', 'rail')
      rail.innerHTML = `<i></i>${marks}`
      const title = make('bdi', 'name', name)
      el.title = name
      el.append(title, rail, make('span', 'under', under))
      return el
    }
    const pick = (el, id) => {
      el.type = 'button'
      el.addEventListener('click', () => { this.#picked = id; this.#el.about.hidden = true; this.#draw() })
      this.#stops.set(id, el)
      return el
    }
    this.#stops.clear()
    this.#el.route.setAttribute('aria-label', w.villages)
    const towns = rows.map((row) => {
      const el = pick(stop('button', 'town', row.name, '', `${STOP}${VAN}`), row.id)
      if (row.note) el.title = `${row.name}, ${row.note}`
      if (editable) this.#takesFiles(el, row.id)
      return el
    })
    const all = rows.length > 1 ? [pick(stop('button', 'town every', w.all, '', '<svg class="stop" viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="10" fill="#1d1d1f"/><path style="opacity:1" d="M6.5 8h9M6.5 11h9M6.5 14h9"/></svg>'), ALL)] : []
    const tail = stop('div', `tail${isOpen ? '' : ' is-end'}`, w.approval, stage === 'sent' ? w.waitingForIt : stage === 'review' ? w.yourDecision : '', STOP)
    tail.style.setProperty('--at', isOpen ? 0 : 1)
    this.#el.route.replaceChildren(...all, ...towns, tail)
  }

  #takesFiles(el, id) {
    el.addEventListener('dragover', (e) => e.preventDefault())
    el.addEventListener('drop', (e) => {
      e.preventDefault()
      e.stopPropagation()
      this.#tell('route-files', { id, files: [...e.dataTransfer.files] })
    })
  }

  // The board: the items of the chosen village, or the lowest of all.

  #drawBoard(chosen) {
    const techs = [...new Set(this.#items.map((i) => i.tech))]
    if (techs.join() !== this.#drawn.board) {
      this.#drawn.board = techs.join()
      this.#renderBoard(techs)
    }
    const play = chosen && this.#play(chosen)
    const answers = chosen ? this.#answers(chosen).map((a, n) => (play.over || n + 1 <= play.step ? a : null)) : this.#lowest()
    this.#cells.forEach((cell, n) => this.#drawCell(cell, this.#items[n], answers[n], Boolean(play && !play.over)))
    this.#el.cards.querySelectorAll('[data-tech]').forEach((card) => {
      const of = answers.filter((a, n) => this.#items[n].tech === card.dataset.tech)
      const mark = of.some((a) => a && !a.ok) ? 'is-fail' : of.every(Boolean) ? 'is-pass' : ''
      if (card.firstChild.className !== mark) card.firstChild.className = mark
    })
  }

  #lowest() {
    const all = this.#data.rows.filter((row) => this.#play(row).over && !row.error).map((row) => this.#answers(row))
    const low = (a) => (!('value' in a) ? Infinity : a.value ?? -1)
    return this.#items.map((_, n) => {
      const of = all.map((answers) => answers[n]).filter(Boolean)
      // One that failed comes before a lower one that passed on its quality.
      return of.sort((a, b) => a.ok - b.ok || low(a) - low(b))[0] ?? null
    })
  }

  #renderBoard(techs) {
    const w = this.#words
    this.#el.board.setAttribute('aria-label', w.result)
    this.#cells = []
    const cards = techs.map((tech) => {
      const card = make('section', 'card')
      card.dataset.tech = tech
      const head = make('h4')
      head.innerHTML = `<span>${tech}</span>${DOT}`
      const list = make('ul')
      list.append(...this.#items.filter((i) => i.tech === tech).map((i) => {
        const li = make('li', 'item')
        li.innerHTML = `${DOT}<span class="label"></span><b class="value"></b><span class="gauge" aria-hidden="true"><i></i></span><small class="limit"></small><span class="sr"></span>`
        li.querySelector('.label').textContent = w.items[i.word]
        li.querySelector('.limit').textContent = w.atLeast(shown(i.limit, i.unit))
        this.#cells.push(li)
        return li
      }))
      card.append(head, list)
      return card
    })
    this.#facts = make('section', 'card facts')
    this.#drawn.facts = ''
    const first = make('div', 'first')
    // 2G has two items only, so what is known of the report goes below it.
    first.append(...(techs[0] === '2G' ? [cards.shift()] : []), this.#facts)
    this.#el.cards.replaceChildren(first, ...cards)
  }

  #drawCell(li, i, answer, isPlaying) {
    const w = this.#words
    const key = answer ? `${answer.ok}:${answer.value}` : ''
    if (li.dataset.key === key) return
    li.dataset.key = key
    li.className = `item${answer ? (answer.ok ? ' is-pass' : ' is-fail') : ''}${answer && isPlaying ? ' is-fresh' : ''}`
    li.querySelector('.value').textContent = !answer || !('value' in answer) ? '' : answer.value == null ? w.none : shown(answer.value, i.unit)
    li.querySelector('.gauge').style.setProperty('--to', !answer ? 0 : 'value' in answer ? reach(answer.value, i) : 1)
    li.lastElementChild.textContent = !answer ? w.notYet : answer.ok ? w.passedWord : w.failedWord
    li.title = [`${this.#labelOf(i)}, ${w.atLeast(shown(i.limit, i.unit))}`, answer?.note].filter(Boolean).join('. ')
  }

  // What is known of the report: its file, who sent it, and what to do with it.

  #drawFacts(chosen) {
    const { rows, editable } = this.#data
    const shownRows = chosen ? [chosen] : rows
    const drawn = JSON.stringify([shownRows.map((r) => [this.#key(r), r.name, r.state, r.file, r.error, this.#play(r).over]), Boolean(chosen), editable])
    if (drawn === this.#drawn.facts) return
    this.#drawn.facts = drawn
    const w = this.#words
    const checked = shownRows.filter((row) => row.check && this.#play(row).over)
    const audits = checked.map((row) => row.check.audit).filter(Boolean)
    const title = make('h4')
    title.append(make('bdi', '', chosen ? chosen.name : w.all))
    const lines = chosen ? [this.#stateOf(chosen)] : checked.length ? [w.lowest(checked.length)] : [w.noReport]
    if (audits.length) lines.push(w.uploadedBy([...new Set(audits.map((a) => apart(a.sent_by)))], when(audits.map((a) => a.checked_at).sort().at(-1))))
    const actions = make('div')
    if (chosen) actions.append(...this.#actionsOf(chosen).map(([word, event]) => button(word, () => this.#tell(event, { id: chosen.id }), w.actionOn(word, chosen.name))))
    if (checked.length) {
      const notes = checked.reduce((sum, row) => sum + row.check.warnings.length, 0)
      actions.append(button(notes ? w.withNotes(notes) : w.about, () => this.#openAbout(chosen, checked)))
    }
    this.#facts.replaceChildren(title, ...lines.filter(Boolean).map((text, n) => {
      const p = make('p', n ? 'extra' : '', text)
      p.title = text
      return p
    }), actions)
  }

  #stateOf(row) {
    const w = this.#words
    if (row.state === 'none') return w.noReport
    if (row.state === 'kept') return w.keptLong
    if (row.state === 'done' && !row.check) return w.before
    return row.size ? `${row.file}, ${formatBytes(row.size)}` : row.file ?? ''
  }

  #actionsOf(row) {
    const w = this.#words
    if (!this.#data.editable) return row.canOpen ? [[w.open, 'route-open']] : []
    if (row.state === 'none') return [[w.add, 'route-pick']]
    if (!this.#play(row).over) return [[w.stop, 'route-remove']]
    const replace = [w.replace, 'route-pick']
    if (row.error && row.canRetry) return [[w.tryAgain, 'route-retry'], replace]
    return row.state === 'green' ? [replace, [w.remove, 'route-remove']] : [replace]
  }

  /** The part an auditor reads: everything known of the check. */
  #openAbout(chosen, checked) {
    const w = this.#words
    const { about } = this.#el
    const unique = (of) => [...new Set(checked.flatMap(of).filter(Boolean))].join(', ')
    const audit = chosen?.check.audit
    const facts = [
      [w.file, chosen?.file], [w.sentBy, unique((row) => row.check.audit?.sent_by)], [w.checkedAt, audit && when(audit.checked_at)], [w.print, audit?.sha256],
      [w.rules, unique((row) => row.check.audit?.rules)], [w.missing, unique((row) => row.check.missing)],
      [w.notes, checked.flatMap((row) => row.check.warnings.map((text) => (chosen ? text : `${apart(row.name)}: ${text}`))).join(' ')],
    ].filter(([, value]) => value)
    const head = make('header')
    const close = button(w.close, () => this.#closeAbout())
    head.append(make('span', '', chosen ? `${w.about}: ${apart(chosen.name)}` : w.about), close)
    const list = make('dl')
    list.append(...facts.flatMap(([label, value]) => {
      const dd = make('dd')
      dd.append(make('bdi', '', value))
      return [make('dt', '', label), dd]
    }))
    about.setAttribute('aria-label', w.about)
    about.replaceChildren(head, list)
    about.hidden = false
    close.focus()
  }

  #closeAbout() {
    this.#el.about.hidden = true
    this.#facts.querySelector('button:last-child')?.focus()
  }

  #say(now) {
    const { big, small, tone, up } = this.#summary()
    const text = `${big}. ${up == null || up === 1 ? small : `${Math.floor(up * 100)}%`}`
    if (text === this.#spoken.text || (!tone && now - this.#spoken.at < SPOKEN_EVERY_MS)) return
    this.#spoken = { at: now, text }
    this.#el.status.textContent = text
  }
}

if (!customElements.get('uep-report-route')) customElements.define('uep-report-route', ReportRoute)

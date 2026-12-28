import { formatBytes } from '../../lib/numbers'
import css from './reportRoute.css.js'
import { WORDS } from './reportRouteWords'
import rings from './rings'

/**
 * <uep-report-route>: the drive test reports of a site and their Resolution 283
 * result (UEP-85): rings for the upload and each technology, and beside them the
 * same rings laid flat, with the value of each item. With several villages it
 * shows the one that is chosen, or the lowest value of all of them.
 *
 * A web component without a framework, so any page can use it:
 *   route.data = { rows, technologies, editable, canDownload, words }
 *     row: { id, name, note, run, state, file, size, sent, secondsLeft, check, error, canRetry, canOpen }
 *     state: none, kept, waiting, sending, checking, green, red, refused, or done for one sent earlier
 * Events: route-pick, route-remove, route-open, route-retry (detail.id), route-files (detail.id, detail.files), route-download.
 *
 * The server checks all items at once. A new upload shows its answer item by
 * item within a second; nothing waits for the motion, and none of it repeats.
 */
const STEP_MS = 80
const SPOKEN_EVERY_MS = 10000
const ALL = 'all'

const item = (tech, word, label, limit, unit) => ({ tech, word, label: `${tech} ${label}`, limit, unit })
const signal = (tech, quality) => [item(tech, 'level', 'signal level', 97, '%'), item(tech, 'quality', 'signal quality', quality, '%')]
const speed = (tech, average, share, up) => [item(tech, 'down', 'download, average', average, 'kbps'), item(tech, tech === '3G' ? 'least3' : 'least4', 'download, minimum', share, '%'), item(tech, 'up', 'upload, average', up, 'kbps')]
/** The items in the order the server answers, with the limits it uses. */
const ITEMS = [...signal('2G', 97), ...signal('3G', 90), ...speed('3G', 1500, 98, 256), ...signal('4G', 90), ...speed('4G', 5000, 98, 1000)]

/** The items of the technologies asked for. When none of them is known, those a
 * report was checked for, or all: the page is never without its result. */
export function itemsOf({ rows, technologies }) {
  const checked = new Set(rows.flatMap((row) => row.check?.criteria.map((c) => c.label) ?? []))
  return [ITEMS.filter((i) => technologies.includes(i.tech)), ITEMS.filter((i) => checked.has(i.label)), ITEMS].find((items) => items.length)
}

const clamp = (v) => Math.min(1, Math.max(0, v))
/** Never rounded up: 96.996% must not read as the 97% it missed. */
const cut = (value) => (Math.floor(value * 100 + 1e-6) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })
export const shown = (value, unit) => (unit === '%' ? `${cut(value)}%` : `${value < 1000 ? (Math.floor(value + 1e-6) / 1000).toFixed(3) : cut(value / 1000)} Mbps`)
/** Beside a label that says the unit already. */
const withoutUnit = (text) => text.replace(' Mbps', '')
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

const DOT = '<svg class="dot" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7.25"/><path class="yes" d="M4.5 8.300l2.4 2.4 4.6-5"/><path class="no" d="M5.3 5.300l5.4 5.400M10.7 5.300l-5.4 5.4"/></svg>'
const HTML = `<style>${css}</style><div class="scene" aria-hidden="true"></div>
<div class="band"><div><h3></h3><p></p></div><button type="button" class="download"></button><button type="button" class="add"></button></div>
<div class="route" role="group"></div>
<div class="board" role="group"><div class="cards"></div></div>
<section class="about" hidden></section>
<span class="sr" role="status"></span>`

class ReportRoute extends HTMLElement {
  #data = { rows: [], technologies: [], editable: false, canDownload: false }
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
  #rings = null
  /** The names wrap when the card gets narrower: what is under them moves down. */
  #watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.#placeScene())
  /** The number of the item that is pointed at; its part of the rings stands out. */
  #hot = null

  constructor() {
    super()
    const root = this.attachShadow({ mode: 'open' })
    root.innerHTML = HTML
    const $ = (selector) => root.querySelector(selector)
    this.#el = { band: $('.band'), title: $('h3'), line: $('.band p'), add: $('.add'), download: $('.download'), route: $('.route'), board: $('.board'), cards: $('.cards'), about: $('.about'), scene: $('.scene'), status: $('[role=status]') }
    this.#el.add.addEventListener('click', () => this.#tell('route-pick', { id: this.#opened()?.id ?? null }))
    this.#el.download.addEventListener('click', () => this.#tell('route-download'))
    this.#el.about.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.#closeAbout() })
  }

  disconnectedCallback() {
    cancelAnimationFrame(this.#frame)
    this.#frame = 0
    this.#watch?.disconnect()
    this.#rings?.destroy()
    this.#rings = null
  }

  connectedCallback() {
    this.#rings = rings(this.#el.scene)
    this.#watch?.observe(this.#el.route)
    this.#draw()
    this.#wake()
  }

  set data(data) {
    const isOther = data.rows.length !== this.#data.rows.length || data.rows.some((row, n) => row.id !== this.#data.rows[n].id)
    this.#data = data
    this.#words = { ...WORDS, ...data.words }
    this.#items = itemsOf(data)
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
  /** The answers so far: they come one by one while an upload of now is played. */
  #known(row) {
    const { over, step } = this.#play(row)
    return this.#answers(row).map((a, n) => (over || n + 1 <= step ? a : null))
  }
  #labelOf(i) { return `${i.tech} ${this.#words.long[i.word]}` }
  #isBad(row) { return this.#play(row).over && (Boolean(row.error) || row.check?.status === 'red') }
  #isGood(row) { return this.#play(row).over && !row.error && (row.check?.status === 'green' || row.state === 'kept') }
  #busy() {
    const open = this.#data.rows.filter((row) => !this.#play(row).over)
    return open.find((row) => row.state !== 'waiting') ?? open[0]
  }

  /** The village the person opened: "Add report" is for it. */
  #opened() { return this.#data.rows.find((row) => row.id === this.#picked) }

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
    const answers = row ? this.#known(row) : this.#lowest()
    this.#drawBand()
    this.#drawRoute(row)
    this.#drawBoard(row, answers)
    this.#drawFacts(row)
    this.#drawRings(row, answers)
  }

  #placeScene() {
    const { scene, band, route } = this.#el
    scene.style.setProperty('--top', `${this.#data.rows.length === 1 ? band.offsetTop + band.offsetHeight : route.offsetTop + route.offsetHeight + 12}px`)
  }

  #drawRings(chosen, answers) {
    if (!this.#rings) return
    const { rows } = this.#data
    const w = this.#words
    this.toggleAttribute('single', rows.length === 1)
    this.toggleAttribute('many', rows.length > 4)
    this.#placeScene()
    const isLive = Boolean(chosen && chosen === this.#busy())
    const up = isLive ? this.#play(chosen).up : 1
    const isUploading = isLive && up < 1
    const isRefused = Boolean(chosen?.error && this.#play(chosen).over)
    const all = answers.length
    const known = answers.filter(Boolean).length
    const good = answers.filter((a) => a?.ok).length
    const [count, unit] = isUploading ? [`${Math.floor(up * 100)}%`, w.unit.uploaded]
      : isLive || isRefused ? [`${known}/${all}`, w.unit.checked]
        : known ? [`${good}/${all}`, w.unit.passed] : [String(all), w.unit.toCheck]
    this.#rings.update({
      up, isLive, isUploading, isRefused, answers, count, unit, hot: this.#hot, isStill: isStill(), uploadWord: w.upload,
      tone: isRefused || known > good ? 'bad' : good === all ? 'good' : '',
      groups: this.#techs().map((tech) => ({ tech, of: this.#items.flatMap((i, n) => (i.tech === tech ? [n] : [])) })),
    })
  }

  #techs() { return [...new Set(this.#items.map((i) => i.tech))] }

  // The band: the answer first, in one line.

  #drawBand() {
    const { band, title, line, add, download } = this.#el
    const { big, small, tone } = this.#summary()
    setText(title, big)
    setText(line, small)
    line.title = small
    band.className = `band${tone ? ` is-${tone}` : ''}`
    setText(add, this.#data.rows.length === 1 || this.#opened() ? this.#words.add : this.#words.addReports)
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
      if (play.up === 1) return { big: w.checkingNow(apart(busy.name)), small: w.itemsChecked(Math.floor(play.step), each) }
      const left = this.#left(busy)
      return { big: w.uploadingNow(apart(busy.name)), small: [w.of(formatBytes(play.up * busy.size).replace(/ MB$/, ''), formatBytes(busy.size)), left].filter(Boolean).join(', '), percent: `${Math.floor(play.up * 100)}%` }
    }
    const good = rows.filter((row) => this.#isGood(row)).length
    const failures = this.#failures()
    if (failures.length) {
      const failed = rows.reduce((sum, row) => sum + this.#answers(row).filter((a) => a && !a.ok).length, 0)
      const [name, text] = failures[0]
      return { big: failed ? w.failed(failed) : w.refused, small: `${apart(name)}: ${text}${failures.length > 1 ? w.andMore(failures.length - 1) : ''}`, tone: 'bad' }
    }
    if (!good && this.#data.editable) return { big: w.nothingYet(rows.length), small: w.howTo }
    const small = rows.length === 1 && good ? w.villagePassed(apart(rows[0].name)) : w.villagesPassed(good, rows.length)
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

  // The villages, when there are several.

  #drawRoute(chosen) {
    const { rows, editable } = this.#data
    const drawn = JSON.stringify([rows.map((row) => [row.id, row.name]), editable])
    if (drawn !== this.#drawn.route) {
      this.#drawn.route = drawn
      this.#renderRoute()
    }
    this.#stops.get(ALL).setAttribute('aria-pressed', String(!chosen))
    rows.forEach((row) => {
      const play = this.#play(row)
      const stop = this.#stops.get(row.id)
      const isOver = this.#isGood(row) || this.#isBad(row)
      stop.className = `town${this.#isGood(row) ? ' is-good' : this.#isBad(row) ? ' is-bad' : ''}`
      stop.setAttribute('aria-pressed', String(row === chosen))
      stop.style.setProperty('--at', isOver ? 1 : play.over ? 0 : play.up / 2 + play.step / this.#items.length / 2)
      setText(stop.querySelector('.sr'), this.#stateWord(row, play))
    })
  }

  /** What the small ring of a village shows, in words. */
  #stateWord(row, play) {
    const w = this.#words
    if (!play.over) return row.state === 'waiting' ? w.waiting : play.up < 1 ? `${Math.floor(play.up * 100)}%` : w.checking
    if (this.#isBad(row)) return w.failedWord
    return this.#isGood(row) ? w.passedWord : row.state === 'done' ? w.notChecked : w.noReport
  }

  #renderRoute() {
    const { rows, editable } = this.#data
    const w = this.#words
    const pick = (id, ...content) => {
      const el = button('', () => { this.#picked = id; this.#el.about.hidden = true; this.#draw() })
      el.append(...content)
      this.#stops.set(id, el)
      return el
    }
    this.#stops.clear()
    this.#el.route.setAttribute('aria-label', w.villages)
    const every = pick(ALL, w.all)
    every.className = 'town every'
    this.#el.route.replaceChildren(every, ...rows.map((row) => {
      const el = pick(row.id, make('span', 'ring'), make('bdi', 'name', row.name), make('span', 'sr'))
      el.title = row.note ? `${row.name}, ${row.note}` : row.name
      if (editable) this.#takesFiles(el, row.id)
      return el
    }))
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

  #drawBoard(chosen, answers) {
    const techs = this.#techs()
    if (techs.join() !== this.#drawn.board) {
      this.#drawn.board = techs.join()
      this.#renderBoard(techs)
    }
    const isPlaying = Boolean(chosen && !this.#play(chosen).over)
    this.#cells.forEach((cell, n) => this.#drawCell(cell, this.#items[n], answers[n], isPlaying))
    this.#el.cards.querySelectorAll('[data-tech]').forEach((card) => {
      const of = answers.filter((_, n) => this.#items[n].tech === card.dataset.tech)
      const mark = of.some((a) => a && !a.ok) ? 'is-fail' : of.every(Boolean) ? 'is-pass' : ''
      if (card.firstChild.className !== mark) card.firstChild.className = mark
      setText(card.querySelector('.n'), of.some(Boolean) ? this.#words.of(of.filter((a) => a?.ok).length, of.length) : '')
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
    const point = (n) => { this.#hot = n; this.#draw() }
    const cards = techs.map((tech) => {
      const card = make('section', 'card')
      card.dataset.tech = tech
      const head = make('h4')
      head.innerHTML = `<span>${tech}</span><span class="n"></span>${DOT}`
      const list = make('ul')
      list.append(...this.#items.filter((i) => i.tech === tech).map((i, at) => {
        const li = make('li', 'item')
        li.innerHTML = '<span class="part" aria-hidden="true"><i></i></span><b class="value"></b><span class="limit"></span><span class="label"></span><span class="sr"></span>' + DOT
        li.style.setProperty('--n', at)
        li.querySelector('.limit').textContent = `\u2265 ${withoutUnit(shown(i.limit, i.unit))}`
        li.querySelector('.label').textContent = w.items[i.word]
        const n = this.#cells.length
        li.addEventListener('pointerenter', () => point(n))
        li.addEventListener('pointerleave', () => point(null))
        this.#cells.push(li)
        return li
      }))
      card.append(head, list)
      return card
    })
    this.#facts = make('section', 'facts')
    this.#drawn.facts = ''
    this.#el.cards.replaceChildren(...cards, this.#facts)
  }

  #drawCell(li, i, answer, isPlaying) {
    const w = this.#words
    const key = answer ? `${answer.ok}:${answer.value}` : ''
    if (li.dataset.key === key) return
    li.dataset.key = key
    li.className = `item${answer ? (answer.ok ? ' is-pass' : ' is-fail') : ''}${answer && isPlaying ? ' is-fresh' : ''}`
    // One kept from the last round has passed; its value is not here any more.
    li.querySelector('.value').textContent = !answer ? '' : !('value' in answer) ? w.keptShort : answer.value == null ? w.none : withoutUnit(shown(answer.value, i.unit))
    li.querySelector('.sr').textContent = !answer ? w.notYet : answer.ok ? w.passedWord : w.failedWord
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
    const lines = chosen ? [this.#stateOf(chosen)] : checked.length ? [w.lowest(checked.length)] : [w.noReport]
    if (audits.length) lines.push(w.uploadedBy([...new Set(audits.map((a) => apart(a.sent_by)))], when(audits.map((a) => a.checked_at).sort().at(-1))))
    const actions = make('div')
    if (chosen) actions.append(...this.#actionsOf(chosen).map(([word, event]) => button(word, () => this.#tell(event, { id: chosen.id }), w.actionOn(word, chosen.name))))
    if (checked.length) {
      const notes = checked.reduce((sum, row) => sum + row.check.warnings.length, 0)
      actions.append(button(notes ? w.withNotes(notes) : w.about, () => this.#openAbout(chosen, checked)))
    }
    this.#facts.replaceChildren(...lines.filter(Boolean).map((text) => {
      const p = make('p', '', text)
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
    const { big, small, tone, percent } = this.#summary()
    const text = `${big}. ${percent ?? small}`
    if (text === this.#spoken.text || (!tone && now - this.#spoken.at < SPOKEN_EVERY_MS)) return
    this.#spoken = { at: now, text }
    this.#el.status.textContent = text
  }
}

if (!customElements.get('uep-report-route')) customElements.define('uep-report-route', ReportRoute)

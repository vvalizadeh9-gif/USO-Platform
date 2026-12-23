import { formatBytes } from '../../lib/numbers'
import css from './reportRoute.css.js'
import { WORDS } from './reportRouteWords'

/**
 * <uep-report-route>: the drive test reports of a site and their Resolution 283
 * result (UEP-85). Its villages are the stops of a route and the columns of a
 * table; the items are the rows. An upload fills its village's column while the
 * marker is on its way there, then every item gets its result.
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
const MOST_FAILURES = 4
const MOVING = ['waiting', 'sending', 'checking']
const MOST_WITH_TAIL = 5

const item = (tech, word, label, limit, unit) => ({ tech, word, label: `${tech} ${label}`, limit, unit })
const signal = (tech, quality) => [item(tech, 'level', 'signal level', 97, '%'), item(tech, 'quality', 'signal quality', quality, '%')]
const speed = (tech, average, share, up) => [item(tech, 'down', 'download, average', average, 'kbps'), item(tech, tech === '3G' ? 'least3' : 'least4', 'download, minimum', share, '%'), item(tech, 'up', 'upload, average', up, 'kbps')]
/** The items in the order the server answers, with the limits it uses. */
const ITEMS = [...signal('2G', 97), ...signal('3G', 90), ...speed('3G', 1500, 98, 256), ...signal('4G', 90), ...speed('4G', 5000, 98, 1000)]

const clamp = (v) => Math.min(1, Math.max(0, v))
/** Never rounded up: 96.996% must not read as the 97% it missed. */
const cut = (value, digits = 0) => (Math.floor(value * 100 + 1e-6) / 100).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: 2 })
const shown = (value, unit) => (unit === '%' ? `${cut(value)}%` : `${value < 1000 ? (value / 1000).toFixed(3) : cut(value / 1000)} Mbps`)
/** In a cell the unit is left out: the row says it once, beside its limit. */
const inCell = (value, unit) => (unit === '%' ? `${cut(value, value === 100 ? 0 : 1)}%` : value < 1000 ? (value / 1000).toFixed(3) : cut(value / 1000, 2))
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
const when = (iso) => (iso ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' }).format(new Date(iso)) : '')

const STOP = '<svg class="stop" viewBox="0 0 22 22" aria-hidden="true"><circle class="o" cx="11" cy="11" r="10"/><path class="yes" d="M6.500 11.500l3 3 6-6.500"/><path class="no" d="M7.500 7.500l7 7M14.500 7.500l-7 7"/></svg>'
const VAN = '<svg class="van" viewBox="0 0 30 16" aria-hidden="true"><rect x="1" y="1" width="28" height="14" rx="5" fill="#ffcb05" stroke="#1d1d1f" stroke-width="2"/><path fill="#1d1d1f" d="M19 4h3.500v8H19zM7 4h3v8H7z"/></svg>'
const RESULT = '<span><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8"/><path class="yes" d="M4.500 8.300l2.400 2.400 4.600-5"/><path class="no" d="M5.300 5.300l5.400 5.400M10.700 5.300l-5.400 5.400"/></svg><b></b></span>'
const HTML = `<style>${css}</style>
<div class="band"><svg class="seal" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="18"/><path class="yes" pathLength="1" d="M10.500 18.500l5 5L26 13"/><path class="no" pathLength="1" d="M12 12l12 12M24 12L12 24"/></svg><div><h3></h3><p></p></div><button type="button" class="download"></button><button type="button" class="add"></button></div>
<ul class="failures" hidden></ul>
<div class="table" tabindex="0" role="region"><table><colgroup></colgroup><thead></thead><tbody></tbody><tfoot></tfoot></table><ul class="notes"></ul></div>
<span class="sr" role="status"></span>`

class ReportRoute extends HTMLElement {
  #data = { rows: [], technologies: [], editable: false, stage: 'open', canDownload: false }
  #words = WORDS
  #plays = new Map()
  #items = []
  #heads = new Map()
  #cells = new Map()
  #zones = new Map()
  #drawn = ''
  #frame = 0
  #last = 0
  #spoken = { at: 0, text: '' }
  #el

  constructor() {
    super()
    const root = this.attachShadow({ mode: 'open' })
    root.innerHTML = HTML
    const $ = (selector) => root.querySelector(selector)
    this.#el = { band: $('.band'), seal: $('.seal'), title: $('h3'), line: $('.band p'), add: $('.add'), download: $('.download'), failures: $('.failures'), box: $('.table'), table: $('table'), cols: $('colgroup'), head: $('thead'), body: $('tbody'), foot: $('tfoot'), notes: $('.notes'), status: $('[role=status]') }
    this.#el.add.addEventListener('click', () => this.#tell('route-pick', { id: null }))
    this.#el.download.addEventListener('click', () => this.#tell('route-download'))
  }

  disconnectedCallback() {
    cancelAnimationFrame(this.#frame)
    this.#frame = 0
  }

  connectedCallback() { this.#wake() }

  set data(data) {
    this.#data = data
    this.#words = { ...WORDS, ...data.words }
    this.#items = ITEMS.filter((i) => data.technologies.includes(i.tech))
    data.rows.forEach((row) => {
      // Only an upload of now is played; what was checked before is simply there.
      if (!this.#plays.has(this.#key(row))) this.#plays.set(this.#key(row), row.run ? { up: 0, step: 0, over: false } : { up: 1, step: this.#items.length, over: true })
    })
    this.#render()
    this.#wake()
  }

  #tell(name, detail) { this.dispatchEvent(new CustomEvent(name, { detail })) }
  #key(row) { return `${row.id}:${row.run ?? 0}` }
  #play(row) { return this.#plays.get(this.#key(row)) }
  #answers(row) { return this.#items.map((i) => (row.state === 'kept' ? { ok: true } : row.check?.criteria.find((c) => c.label === i.label) ?? null)) }
  #labelOf(i) { return `${i.tech} ${this.#words.items[i.word].replace(/^./, (c) => c.toLowerCase())}` }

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
    this.#el.box.classList.toggle('is-still', still)
    this.#data.rows.forEach((row) => this.#advance(row, this.#play(row), ms, still))
    this.#render()
    this.#data.rows.forEach((row) => this.#draw(row, this.#play(row)))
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

  /** What a village's column shows: a way in, its upload, what went wrong, or its items. */
  #modeOf(row) {
    if (row.error) return 'error'
    if (row.state === 'none') return 'none'
    if (row.state === 'done' && !row.check) return 'old'
    return this.#play(row).up < 1 || (MOVING.includes(row.state) && !row.check) ? 'way' : 'items'
  }

  /** The table is built again only when a column changes what it is. */
  #render() {
    const { rows, editable, stage, technologies, canDownload } = this.#data
    const drawn = JSON.stringify([rows.map((r) => [this.#key(r), r.name, r.state, r.file, r.error, this.#modeOf(r)]), editable, stage, technologies, canDownload])
    if (drawn === this.#drawn || !this.#items.length) return
    this.#drawn = drawn
    const { add, download, table, box } = this.#el
    const w = this.#words
    add.textContent = w.addReports
    download.textContent = w.download
    add.hidden = !editable
    download.hidden = !canDownload
    box.setAttribute('aria-label', w.table)
    table.setAttribute('aria-label', w.table)
    const hasTail = rows.length <= MOST_WITH_TAIL
    table.style.setProperty('--count', rows.length)
    table.style.setProperty('--tail', hasTail ? '84px' : '0px')
    this.#el.cols.replaceChildren(make('col', 'c-tech'), make('col', 'c-item'), ...rows.map(() => make('col', 'c-town')), ...(hasTail ? [make('col')] : []))
    this.#renderHead(hasTail)
    this.#renderBody(hasTail)
    this.#renderFoot()
  }

  #renderHead(hasTail) {
    const { rows, stage } = this.#data
    const w = this.#words
    const first = make('th')
    first.colSpan = 2
    first.scope = 'col'
    const heads = make('span', 'heads')
    heads.append(make('span', '', w.item), make('span', '', w.needs))
    first.append(heads)
    this.#heads.clear()
    const towns = rows.map((row) => {
      const th = make('th', 'town')
      th.scope = 'col'
      const name = make('bdi', 'name', row.name)
      name.title = row.name
      const rail = make('span', 'rail')
      rail.innerHTML = `<i></i>${STOP}${VAN}`
      const under = make('span', 'under')
      const act = make('span', 'do')
      const [word, event] = this.#actionOf(row)
      if (word) act.append(button(word, () => this.#tell(event, { id: row.id }), w.actionOn(word, row.name)))
      th.append(name, rail, under, act)
      this.#heads.set(row.id, { th, rail, under })
      return th
    })
    const tr = make('tr')
    tr.append(first, ...towns)
    if (hasTail) {
      const tail = make('th', `town tail${stage === 'open' ? '' : ' is-end'}`)
      tail.scope = 'col'
      const rail = make('span', 'rail')
      rail.innerHTML = `<i></i>${STOP}`
      rail.style.setProperty('--at', stage === 'open' ? 0 : 1)
      tail.append(make('span', 'name', w.approval), rail, make('span', 'under', stage === 'sent' ? w.waitingForIt : stage === 'review' ? w.yourDecision : ''))
      tr.append(tail)
    }
    this.#el.head.replaceChildren(tr)
  }

  #actionOf(row) {
    const w = this.#words
    if (!this.#data.editable) return row.canOpen ? [w.open, 'route-open'] : []
    if (row.state === 'none') return []
    if (MOVING.includes(row.state)) return [w.stop, 'route-remove']
    return row.state === 'green' ? [w.remove, 'route-remove'] : [w.replace, 'route-pick']
  }

  #renderBody(hasTail) {
    const { rows } = this.#data
    const w = this.#words
    this.#cells.clear()
    this.#zones.clear()
    const modes = rows.map((row) => this.#modeOf(row))
    this.#el.body.replaceChildren(...this.#items.map((i, n) => {
      const isFirst = this.#items[n - 1]?.tech !== i.tech
      const tr = make('tr', this.#items[n + 1]?.tech !== i.tech ? 'is-last' : '')
      if (isFirst) {
        const tech = make('th', 'tech', i.tech)
        tech.scope = 'rowgroup'
        tech.rowSpan = this.#items.filter((x) => x.tech === i.tech).length
        tr.append(tech)
      }
      const th = make('th', 'item')
      th.scope = 'row'
      const line = make('span', '', w.items[i.word])
      line.append(make('small', '', w.atLeast(shown(i.limit, i.unit))))
      th.append(line)
      tr.append(th)
      rows.forEach((row, at) => {
        if (modes[at] === 'items') {
          const td = make('td', 'cell')
          td.innerHTML = RESULT
          this.#cells.set(row.id, [...(this.#cells.get(row.id) ?? []), td])
          tr.append(td)
        } else if (n === 0) tr.append(this.#zone(row, modes[at]))
      })
      if (hasTail) tr.append(make('td', 'blank'))
      return tr
    }))
  }

  #zone(row, mode) {
    const w = this.#words
    const td = make('td', 'zone')
    td.rowSpan = this.#items.length
    if (mode === 'none' && this.#data.editable) {
      const add = button('', () => this.#tell('route-pick', { id: row.id }), `${w.add}: ${row.name}`)
      add.append(make('b', '', w.drop), make('span', '', w.choose))
      td.append(add)
    } else if (mode === 'way') {
      const fill = make('div', 'fill')
      fill.append(make('b'), make('span'), make('span'))
      this.#zones.set(row.id, fill)
      td.append(fill)
    } else if (mode === 'error') {
      const wrong = make('div', 'wrong')
      wrong.append(make('span', '', row.error))
      if (row.canRetry) wrong.append(button(w.tryAgain, () => this.#tell('route-retry', { id: row.id }), w.actionOn(w.tryAgain, row.name)))
      td.append(wrong)
    } else {
      const plain = make('div')
      plain.append(make('span', '', mode === 'old' ? w.before : w.noReport))
      td.append(plain)
    }
    if (this.#data.editable) {
      td.addEventListener('dragover', (e) => { e.preventDefault(); td.classList.add('is-over') })
      td.addEventListener('dragleave', () => td.classList.remove('is-over'))
      td.addEventListener('drop', (e) => {
        e.preventDefault()
        e.stopPropagation()
        td.classList.remove('is-over')
        this.#tell('route-files', { id: row.id, files: [...e.dataTransfer.files] })
      })
    }
    return td
  }

  /** Who checked what, and when: the part an auditor reads. */
  #renderFoot() {
    const { rows } = this.#data
    const w = this.#words
    const isAny = (of) => rows.some((row) => of(row))
    const lines = [
      [w.file, (row) => row.file], [w.sentBy, (row) => row.check?.audit?.sent_by], [w.checkedAt, (row) => when(row.check?.audit?.checked_at)],
      [w.print, (row) => row.check?.audit?.sha256, (value) => `${value.slice(0, 8)}…`],
    ].filter(([, of]) => isAny(of))
    this.#el.foot.replaceChildren(...lines.map(([label, of, short]) => {
      const tr = make('tr')
      const th = make('th', '', label)
      th.scope = 'row'
      th.colSpan = 2
      tr.append(th, ...rows.map((row) => {
        const value = of(row) ?? ''
        const td = make('td')
        td.append(make('bdi', '', value && short ? short(value) : value))
        td.title = value
        return td
      }))
      return tr
    }))
    const checked = rows.filter((row) => row.check && this.#play(row).over)
    const rules = [...new Set(checked.map((row) => row.check.audit?.rules).filter(Boolean))]
    const missing = checked[0]?.check.missing ?? []
    const notes = [
      ...checked.flatMap((row) => row.check.warnings.map((text) => [`${apart(row.name)}: ${text}`, 'is-warning'])),
      ...rules.map((text) => [`${w.rules}: ${text}.`]),
      ...(missing.length ? [[w.missing(missing.join(', '))]] : []),
    ]
    this.#el.notes.replaceChildren(...notes.map(([text, className]) => make('li', className, text)))
  }

  #draw(row, play) {
    const w = this.#words
    const all = this.#items.length
    const { th, rail, under } = this.#heads.get(row.id)
    const isBad = play.over && (Boolean(row.error) || row.check?.status === 'red')
    const isGood = play.over && !isBad && (row.check?.status === 'green' || row.state === 'kept')
    const isBusy = !play.over && row.state !== 'waiting'
    th.className = `town${isGood ? ' is-good' : isBad ? ' is-bad' : isBusy ? ' is-busy' : ''}`
    rail.style.setProperty('--at', isBusy ? play.up / 2 + (play.step / all) / 2 : isGood ? 1 : isBad ? 0.5 : 0)
    rail.lastElementChild.style.display = isBusy && row === this.#data.rows.find((r) => !this.#play(r).over && r.state !== 'waiting') ? '' : 'none'
    const answers = this.#answers(row)
    const passed = answers.filter((a, n) => a?.ok && (play.over || n + 1 <= play.step)).length
    under.textContent = row.state === 'none' ? row.note ?? '' : row.error ? '' : row.state === 'waiting' ? w.waiting : play.up < 1 ? `${Math.floor(play.up * 100)}%`
      : row.check ? w.of(passed, all) : row.state === 'kept' ? w.kept : row.state === 'done' ? w.notChecked : w.checking
    if (row.state === 'kept') under.title = w.keptLong
    const fill = this.#zones.get(row.id)
    if (fill) {
      const [percent, size, left] = fill.children
      fill.style.setProperty('--up', play.up)
      percent.textContent = `${Math.floor(play.up * 100)}%`
      size.textContent = row.state === 'waiting' ? formatBytes(row.size) : w.of(formatBytes(play.up * row.size).replace(/ MB$/, ''), formatBytes(row.size))
      left.textContent = row.state === 'waiting' ? w.waiting : play.up === 1 ? w.checking : this.#left(row.secondsLeft)
    }
    this.#cells.get(row.id)?.forEach((td, n) => this.#drawCell(td, this.#items[n], answers[n], play, n))
  }

  #drawCell(td, i, answer, play, n) {
    const mode = !answer || (play.step < n + 1 && !play.over) ? '' : answer.ok ? 'is-pass' : 'is-fail'
    if (!mode || td.classList.contains(mode)) return
    const w = this.#words
    const value = 'value' in answer ? (answer.value == null ? w.none : inCell(answer.value, i.unit)) : ''
    td.classList.add(mode)
    if (!play.over) td.classList.add('is-fresh')
    td.querySelector('b').textContent = value
    td.querySelector('b').style.fontWeight = 'inherit'
    td.append(make('span', 'sr', answer.ok ? w.passedWord : w.failedWord))
    td.title = answer.note ?? ''
  }

  #left(seconds) {
    if (!Number.isFinite(seconds)) return ''
    return seconds < 60 ? this.#words.secondsLeft(Math.max(1, Math.round(seconds))) : this.#words.minutesLeft(Math.round(seconds / 60))
  }

  #failures() {
    const w = this.#words
    return this.#data.rows.filter((row) => this.#play(row).over).flatMap((row) => {
      if (row.error) return [[row.name, row.error]]
      return this.#answers(row).flatMap((a, n) => {
        const i = this.#items[n]
        return a && !a.ok ? [[row.name, w.isNot(this.#labelOf(i), a.value == null ? w.noSamples : shown(a.value, i.unit), shown(i.limit, i.unit))]] : []
      })
    })
  }

  /** Who sent these reports and when the last one was checked, for the line under the result. */
  #sentBy() {
    const audits = this.#data.rows.map((row) => row.check?.audit).filter(Boolean)
    if (!audits.length || this.#data.stage === 'open') return []
    return [this.#words.uploadedBy([...new Set(audits.map((a) => apart(a.sent_by)))], when(audits.map((a) => a.checked_at).sort().at(-1)))]
  }

  /** The answer first, in one line, and what is behind it. */
  #summary(failures) {
    const w = this.#words
    const { rows } = this.#data
    const villages = rows.filter((row) => this.#play(row).over && (row.check?.status === 'green' || row.state === 'kept')).length
    const line = w.villagesPassed(villages, rows.length)
    const busy = rows.find((row) => !this.#play(row).over && row.state !== 'waiting')
    if (busy) {
      const play = this.#play(busy)
      return [play.up < 1 ? w.uploadingNow(apart(busy.name), Math.floor(play.up * 100)) : w.checkingNow(apart(busy.name), Math.floor(play.step), this.#items.length), line, '']
    }
    const failed = rows.reduce((sum, row) => sum + this.#answers(row).filter((a) => a && !a.ok).length, 0)
    if (failed) return [w.failed(failed), line, 'bad']
    if (failures.length) return [w.refused, line, 'bad']
    if (!villages) return [w.nothingYet(rows.length), this.#data.editable ? w.howTo : line, '']
    const all = rows.length * this.#items.length
    return villages === rows.length ? [w.allPassed(all), [line, ...this.#sentBy()].join('\n'), 'good'] : [w.passed(villages * this.#items.length, all), line, '']
  }

  #say(now) {
    const { title, line, seal, failures: list, status } = this.#el
    const failures = this.#failures()
    const [big, small, tone] = this.#summary(failures)
    if (title.textContent !== big) title.textContent = big
    if (line.textContent !== small) line.textContent = small
    seal.style.display = tone ? '' : 'none'
    seal.classList.toggle('is-bad', tone === 'bad')
    const key = JSON.stringify(failures)
    if (list.dataset.key !== key) {
      list.dataset.key = key
      list.hidden = !failures.length
      list.replaceChildren(...failures.slice(0, MOST_FAILURES).map(([name, text]) => {
        const li = make('li')
        li.append(make('bdi', '', name), `: ${text}`)
        return li
      }), ...(failures.length > MOST_FAILURES ? [make('li', '', this.#words.andMore(failures.length - MOST_FAILURES))] : []))
      this.#renderFoot()
    }
    if (big === this.#spoken.text || (!tone && now - this.#spoken.at < SPOKEN_EVERY_MS)) return
    this.#spoken = { at: now, text: big }
    status.textContent = [`${big}. ${small}`, ...failures.slice(0, MOST_FAILURES).map(([name, text]) => `${name}: ${text}`)].join('. ').replaceAll('\n', '. ')
    this.#renderFoot()
  }
}

if (!customElements.get('uep-report-route')) customElements.define('uep-report-route', ReportRoute)

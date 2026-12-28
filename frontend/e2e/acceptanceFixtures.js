// The Acceptance app's API for the browser tests (UEP-82): a small server
// with a memory, so a village can go the whole way -- rejected, recovered,
// approved, filed again, confirmed -- across the people who move it. Shapes
// follow backend/app/api/acceptance_cases.py and validation.py; the rules
// themselves are the backend's and are tested there.

export const LONGEST_NAME = 'مجتمع خدماتی رفاهی بین راهی شهید حاج قاسم سلیمانی'
const NAMES = ['صیادلر', 'موتور چنگیز', 'موردوییه', 'سردشت سرجنگل', 'چاه سرخ', 'گنبدکنار', LONGEST_NAME, 'ده نو']
const PROVINCES = ['کرمان', 'اصفهان', 'گیلان', 'یزد']
const TECHS = ['2G', '3G', '4G']

export const CONTRACTORS = [{ id: 1, name: 'Huawei' }, { id: 2, name: 'Pars Tel' }]
export const OWNERS = [
  ['Contractor', 'Contractor'], ['CpgRolloutPM', 'CPG Project'], ['NwgPlanning', 'NWG RND'], ['CpgPower', 'CPG Power'],
  ['CpgPso', 'CPG PSO'], ['ManagedService', 'MS'], ['PM', 'PM'],
].map(([role, name]) => ({ role, name }))
const ownerName = (role) => OWNERS.find((o) => o.role === role)?.name ?? null

const reason = (authority) => ([code, label, owner_role]) => ({ code, authority, label, owner_role, owner: ownerName(owner_role) })
export const REASONS = {
  ICT: [
    ['ict_down_site', 'Down Site', 'CpgRolloutPM'], ['ict_drive_test', 'Drive Test', 'Contractor'], ['ict_route', 'Route', 'Contractor'],
    ['ict_coverage', 'Coverage', 'NwgPlanning'], ['ict_distance', 'Distance', 'NwgPlanning'], ['ict_blocked', 'Blocked', 'NwgPlanning'], ['ict_other', 'Other', null],
  ].map(reason('ICT')),
  CRA: [
    ['cra_resolution_283', 'Resolution No. 283', 'Contractor'], ['cra_incomplete_route', 'Incomplete Route', 'Contractor'],
    ['cra_documentation', 'Documentation', 'Contractor'], ['cra_down_site', 'Down Site', 'CpgRolloutPM'], ['cra_other', 'Other', null],
  ].map(reason('CRA')),
}
const reasonOf = (code) => [...REASONS.ICT, ...REASONS.CRA].find((r) => r.code === code)

const DAY = 86400000
const daysAgo = (n) => new Date(Date.now() - n * DAY).toISOString()
const dayAgo = (n) => daysAgo(n).slice(0, 10)
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const latin = (text) => String(text).replace(/[۰-۹]/g, (d) => FA_DIGITS.indexOf(d))

const step = (kind, title, at, extra = {}) => ({ kind, title, date: at.slice(0, 10), status_step: kind !== 'comment', sub: null, note: null, actor: null, letter: null, delta_days: null, ...extra })

const LETTERS = {
  ICT: [
    { id: '9870', due: -2, evidence: [{ id: 11, kind: 'scan', viewer: 'pdf', filename: 'ict-9870.pdf' }, { id: 31, kind: 'attachment', viewer: 'file', filename: 'villages-9870.xlsx' }] },
    { id: '9941', due: 1, evidence: [{ id: 12, kind: 'scan', viewer: 'pdf', filename: 'ict-9941.pdf' }] },
  ],
  CRA: [
    { id: '77', due: 0, evidence: [{ id: 21, kind: 'scan', viewer: 'email', filename: 'cra-answer.eml' }] },
  ],
}

/** One village with one authority. `kind` picks where on its way it stands. */
function seedCase(authority, i) {
  const kind = ['none', 'rejected', 'waiting', 'team', 'filed', 'recovered'][i % 6]
  const id = (authority === 'ICT' ? 1000 : 2000) + i
  const place = Math.floor(i / 6)
  const reasons = REASONS[authority].filter((r) => (kind === 'rejected' ? r.owner_role === 'Contractor' : r.owner_role && r.owner_role !== 'Contractor'))
  const isRejected = ['rejected', 'team', 'recovered'].includes(kind)
  const why = isRejected ? reasons[place % reasons.length] : null
  const days = 40 - (i % 38)
  const c = {
    case_id: id, village_id: 100 + i, village_code: String(2316000 + i), village_name: i === 9 ? null : NAMES[i % NAMES.length],
    site_code: `S${1100 + Math.floor(i / 2)}`, work_item_id: 500 + i, province: PROVINCES[i % PROVINCES.length],
    contractor: CONTRACTORS[i % 5 === 3 ? 1 : 0], state: isRejected ? 'rejected' : 'waiting', filled: kind !== 'none', days,
    techs: Object.fromEntries(TECHS.map((tech) => [tech, isRejected && tech === '4G' ? 'rejected' : isRejected ? 'approved' : 'waiting'])),
    category: why?.code ?? null, owner: why?.owner_role ?? null, returned: null, recovery: null, recovered: false, submission: null,
    rejected: isRejected ? { comment: `${authority} did not accept the 4G route`, at: dayAgo(days) } : null,
    comment: kind === 'waiting' ? { text: 'Asked for the letter, it comes next week', by: 'Majid Naseri', at: daysAgo(3) } : null,
    steps: [step('dt', 'DT approved', daysAgo(80)), step('submitted', `Submitted to ${authority}`, daysAgo(60))],
  }
  if (isRejected) c.steps.push(step('rejected', `Rejected · ${why.label}`, daysAgo(days), { note: c.rejected.comment, letter: { no: '9123', date_shamsi: '1405/08/02' } }))
  if (kind === 'recovered') c.recovery = { status: 'waiting', event_id: id, by: 'Sina Karimi', at: daysAgo(2), comment: 'The site is on air again since Monday', files: [{ index: 0, filename: 'alarm-log.pdf' }] }
  if (kind === 'filed') c.submission = seedFiling(authority, c, place)
  return c
}

function seedFiling(authority, c, place) {
  const letter = LETTERS[authority][place % LETTERS[authority].length]
  const isRejected = place % 3 === 1
  const why = isRejected ? REASONS[authority][1] : null
  return {
    submission_id: c.case_id * 10, version: 1, letter_id: letter.id, status: 'waiting', filed_at: daysAgo(3 + place), filed_by: 'Majid Naseri',
    techs: { '2G': 'approved', '3G': 'approved', '4G': isRejected ? 'rejected' : 'approved' }, category: why?.code ?? null, owner: why?.owner_role ?? null,
    comment: isRejected ? 'Route differs from the plan' : 'All approved',
  }
}

const techList = (techs) => TECHS.filter((tech) => techs[tech]).map((tech) => ({ tech, state: techs[tech] }))
const isTeam = (role) => role !== 'Contractor' && OWNERS.some((o) => o.role === role) && role !== 'PM'

const journeyStep = (id, authority, kind, title, at, rest = {}) => ({
  id, authority, kind, title, at: new Date(at).toISOString(), day_only: false,
  who: null, role: null, result: null, note: null, letter: null, changes: [], ...rest,
})

export class AcceptanceServer {
  constructor(count = 48) {
    this.cases = Object.fromEntries(['ICT', 'CRA'].map((authority) => [authority, Array.from({ length: count }, (_, i) => seedCase(authority, i))]))
    this.letters = { ICT: [...LETTERS.ICT], CRA: [...LETTERS.CRA] }
    this.nextId = 90000
    /** Every request that changed something: { path, body }. */
    this.sent = []
  }

  all() { return [...this.cases.ICT, ...this.cases.CRA] }

  authorityOf(c) { return this.cases.ICT.includes(c) ? 'ICT' : 'CRA' }

  /** @param {() => object} readBody  read only for the paths that are answered here
   * @returns {{ body: unknown } | null} null for a path that is not Acceptance's */
  answer(method, url, readBody, user) {
    const { pathname, searchParams } = new URL(url)
    const path = pathname.replace('/api/v1', '')
    const ask = Object.fromEntries(searchParams)
    const authority = ask.authority || 'ICT'
    let body = null
    const GETS = [
      [/^\/acceptance\/inbox$/, () => this.inbox(authority, ask, user)],
      [/^\/acceptance\/categories$/, () => this.categories(authority, user)],
      [/^\/acceptance\/filings$/, () => this.filings(authority, ask)],
      [/^\/acceptance\/filings\/(\d+)$/, (id) => this.filing(id, user)],
      [/^\/acceptance\/cases\/(\d+)\/history$/, (id) => this.history(authority, id)],
      [/^\/acceptance\/villages\/(\d+)\/journey$/, (id) => this.journey(id)],
      [/^\/acceptance\/people$/, () => this.people()],
      [/^\/acceptance\/actions$/, () => this.actions(authority, ask)],
      [/^\/acceptance\/my-work\/validation\/villages$/, () => this.checks(authority, ask)],
      [/^\/acceptance\/my-work\/evidence\/\d+\/sheet$/, () => this.sheet()],
      [/^\/acceptance\/my-work\/evidence\/\d+\/email$/, () => EMAIL],
    ]
    // Read when they run: the body is not here yet.
    const POSTS = [
      [/^\/acceptance\/villages\/resolve$/, () => this.resolve(body, user)],
      [/^\/acceptance\/cases\/update$/, () => this.update(body, user)],
      [/^\/acceptance\/cases\/(\d+)\/basket$/, (id) => this.basket(id, body, user)],
      [/^\/acceptance\/filings\/(\d+)\/correct$/, (id) => this.correct(id, body, user)],
      [/^\/acceptance\/letters\/review$/, () => this.reviewLetters(body, user)],
      [/^\/acceptance\/recoveries\/review$/, () => this.reviewRecoveries(body, user)],
    ]
    for (const [pattern, run] of method === 'POST' ? POSTS : GETS) {
      const found = path.match(pattern)
      if (!found) continue
      if (method === 'POST') body = readBody()
      if (method === 'POST' && !path.endsWith('/resolve')) this.sent.push({ path, body })
      return { body: run(Number(found[1])) }
    }
    return null
  }

  // ---- Reading ----
  row(c, authority, role) {
    const isTheirs = c.state === 'rejected' && c.owner !== 'Contractor'
    const inValidation = Boolean(c.submission) || c.recovery?.status === 'waiting'
    const bucket = inValidation ? 'in_validation' : c.state === 'rejected' ? (role === 'Contractor' && isTheirs ? 'rejected_teams' : 'rejected') : c.filled ? 'waiting' : 'not_filled'
    const { contractor, comment, techs, category, owner, days, steps: _steps, submission: _submission, filled: _filled, ...rest } = c
    return {
      ...rest, contractor: contractor.name, contractor_id: contractor.id, category: reasonOf(category)?.label ?? null, category_code: category, owner_role: owner,
      basket_owner: c.state !== 'rejected' || owner === 'Contractor' ? contractor.name : ownerName(owner), status_bucket: bucket, days_in_basket: days, over_sla: days > 30,
      stale: !comment, in_validation: inValidation, with_others: role === 'Contractor' && isTheirs, techs: techList(techs),
      last_comment: comment && { text: comment.text, by: comment.by, age_days: Math.round((Date.now() - new Date(comment.at)) / DAY) },
    }
  }

  inbox(authority, ask, user) {
    const role = user.role.name
    const mine = this.cases[authority].filter((c) => c.state !== 'approved' && (
      role === 'Contractor' ? c.contractor.id === 1 : !isTeam(role) || (c.state === 'rejected' && c.owner === role && c.recovery?.status !== 'waiting')))
    const q = (ask.q || '').toLowerCase()
    const rows = mine.filter((c) => (!ask.contractor_id || c.contractor.id === Number(ask.contractor_id))
      && (!q || [c.village_name, c.village_code, c.site_code].some((v) => String(v ?? '').toLowerCase().includes(q)))).map((c) => this.row(c, authority, role))
    const buckets = { not_filled: 0, rejected: 0, waiting: 0, rejected_teams: 0, in_validation: 0 }
    for (const row of rows) buckets[row.status_bucket] += 1
    const isMtn = role === 'PM' || role === 'Coordinator'
    return {
      authority, view: 'villages', rows, buckets, counts: { all: rows.length }, groups: [], sla_days: 30, fresh_days: 7, contractors: role === 'Contractor' ? [] : CONTRACTORS,
      can: {
        record_letters: !isTeam(role), comment: true, fix: true, change_basket: isMtn, choose_owner: isMtn, check_recoveries: isMtn,
        owner_fix: isTeam(role), lands_directly: isMtn, read_only: role === 'Viewer',
      },
    }
  }

  categories(authority, user) {
    return { reasons: REASONS[authority].map((r, i) => ({ id: i + 1, ...r })), owners: OWNERS, can_choose_owner: ['PM', 'Coordinator'].includes(user.role.name) }
  }

  history(authority, villageId) {
    const c = this.cases[authority].find((x) => x.village_id === villageId)
    const steps = c.steps.map((s, i) => ({ ...s, delta_days: i ? Math.round((new Date(s.date) - new Date(c.steps[i - 1].date)) / DAY) : null }))
    return { authority, steps: [...steps, step('now', c.state === 'rejected' ? `Now · with ${ownerName(c.owner)}` : `Now · waiting for ${authority}`, daysAgo(0), { delta_days: 2 })] }
  }

  /** The approval journey of one village with ICT and CRA, oldest first. */
  journey(villageId) {
    const found = ['ICT', 'CRA'].map((a) => [a, this.cases[a].find((c) => c.village_id === villageId)]).filter(([, c]) => c)
    const cpm = journeyStep(`cpm-${villageId}`, 'ICT', 'cpm', 'Pending in the CPM file', daysAgo(120))
    const steps = found.flatMap(([authority, c]) => [
      ...c.steps.map((s, i) => journeyStep(`${authority}-${i}`, authority, s.kind, s.title, s.date, { who: 'Sara Karimi', role: 'Coordinator', note: s.note ?? null })),
      ...(c.past ?? []).flatMap((f) => [
        journeyStep(`f${f.submission_id}`, authority, 'filed', 'Result filed', f.filed_at, { who: f.filed_by, role: 'Huawei', note: f.comment || null, letter: { no: this.letterOf(authority, f.letter_id).number } }),
        ...(f.corrected ?? []).map((line, i) => journeyStep(`c${f.submission_id}-${i}`, authority, 'corrected', 'Result corrected', daysAgo(0), { who: line.by, role: 'PM', note: line.note, changes: line.changes })),
      ]),
    ])
    const sides = found.map(([authority, c]) => ({
      authority, name: c.state === 'approved' ? 'Approved' : 'Waiting', tone: c.state === 'approved' ? 'good' : 'wait',
      holder: c.state === 'approved' ? null : `With ${c.contractor.name}`, days: c.days, since: dayAgo(c.days),
    }))
    return { steps: [cpm, ...steps].sort((a, b) => a.at.localeCompare(b.at)), sides }
  }

  people() { return { people: [{ id: 1, name: 'Sara Karimi' }] } }

  actions(authority, ask) {
    const rows = this.cases[authority].slice(0, 3).map((c, i) => ({
      ...journeyStep(`a${i}`, authority, 'comment', 'Comment', daysAgo(i + 1), { who: 'Sara Karimi', role: 'Coordinator', note: 'Called the office' }),
      village_id: c.village_id, village_code: c.village_code, village_name: c.village_name, site_code: c.site_code, province: c.province,
    }))
    return { name: 'Sara Karimi', role: 'Coordinator', rows: rows.filter((r) => !ask.q || r.village_code.includes(ask.q)), more: false }
  }

  letterOf(authority, id) {
    const letter = this.letters[authority].find((l) => l.id === id)
    return { id, number: letter.number ?? id, date: letter.date ?? dayAgo(9), date_shamsi: '1405/09/21', due_days: letter.due, late: letter.due < 0, evidence: letter.evidence }
  }

  filedRows(authority) {
    return this.cases[authority].filter((c) => c.submission || c.past).flatMap((c) => [c.submission, ...(c.past ?? [])].filter(Boolean).map((f) => [c, f]))
  }

  filingRow(authority, c, f) {
    const letter = this.letterOf(authority, f.letter_id)
    return {
      submission_id: f.submission_id, village_id: c.village_id, village_code: c.village_code, village_name: c.village_name, site_code: c.site_code, province: c.province,
      contractor: c.contractor.name, techs: TECHS.filter((t) => f.techs[t]).map((tech) => ({ tech, result: f.techs[tech] })), letter_no: letter.number, letter_date: letter.date,
      filed_by: f.filed_by, filed_at: f.filed_at, status: f.status, review_comment: f.review_comment ?? null,
      source: 'uep', corrected: Boolean(f.corrected),
    }
  }

  filings(authority, ask) {
    const all = this.filedRows(authority).map(([c, f]) => this.filingRow(authority, c, f))
    const found = all.filter((r) => !ask.q || [r.village_name, r.village_code, r.site_code, r.letter_no].some((v) => String(v ?? '').includes(ask.q)))
    const counts = { waiting: 0, confirmed: 0, returned: 0 }
    for (const row of found) counts[row.status] += 1
    const rows = found.filter((r) => !ask.status || ask.status === 'all' || r.status === ask.status)
    return { rows, total: rows.length, counts, next_cursor: null }
  }

  filing(id, user) {
    for (const authority of ['ICT', 'CRA']) {
      const hit = this.filedRows(authority).find(([, f]) => f.submission_id === id)
      if (!hit) continue
      const [c, f] = hit
      const letter = this.letterOf(authority, f.letter_id)
      return {
        ...this.filingRow(authority, c, f), comment: f.comment, letter_date_shamsi: letter.date_shamsi,
        why: f.category ? { reason: reasonOf(f.category).label, owner: ownerName(f.owner) } : null,
        evidence: letter.evidence.map(({ id: file, kind, viewer, filename }) => ({ id: file, role: kind, kind: viewer, filename })),
        category: f.category ?? null, owner_role: f.owner ?? null,
        can_correct: ['PM', 'Coordinator'].includes(user?.role.name) && f.status === 'confirmed' && c.past[0] === f && !c.submission,
        chain: [
          { title: 'Pending in the CPM file', date: dayAgo(120), sub: null, dot: 'waiting' },
          { title: 'Result filed', date: f.filed_at.slice(0, 10), sub: `UEP, by ${f.filed_by}`, letter: { no: letter.number }, note: f.comment || null, dot: 'filed' },
          ...(f.corrected ?? []),
        ],
      }
    }
    return null
  }

  checks(authority, ask) {
    const q = (ask.q || '').toLowerCase()
    const cases = this.cases[authority].filter((c) => (!ask.contractor_id || c.contractor.id === Number(ask.contractor_id))
      && (!q || [c.village_name, c.village_code, c.site_code, c.submission?.letter_id].some((v) => String(v ?? '').toLowerCase().includes(q))))
    const base = (c) => ({ village_id: c.village_id, village_code: c.village_code, village_name: c.village_name, site_code: c.site_code, province: c.province, contractor: c.contractor.name })
    const rows = cases.filter((c) => c.submission).map((c) => {
      const f = c.submission
      const letter = this.letterOf(authority, f.letter_id)
      return {
        ...base(c), submission_id: f.submission_id, version: f.version, letter_id: f.letter_id, late: letter.late, has_evidence: true,
        has_rejection: Object.values(f.techs).includes('rejected'), techs: TECHS.filter((t) => f.techs[t]).map((tech) => ({ tech, requested: true, claimed_status: f.techs[tech] })),
        proposed_category: f.category, proposed_reason: reasonOf(f.category)?.label ?? null, proposed_owner: f.owner, proposed_owner_name: ownerName(f.owner), proposed_comment: f.comment,
      }
    })
    const recoveries = cases.filter((c) => c.recovery?.status === 'waiting').map((c, i) => ({
      ...base(c), case_id: c.case_id, tech: TECHS.filter((t) => c.techs[t] === 'rejected').join(', '), category: c.category, reason: reasonOf(c.category).label,
      owner_role: c.owner, owner: ownerName(c.owner), late: i === 0, due_days: i === 0 ? -1 : 1, rejected: c.rejected, recovery: c.recovery,
    }))
    const letters = this.letters[authority].map((l) => this.letterOf(authority, l.id)).map((l) => {
      const own = rows.filter((r) => r.letter_id === l.id)
      return { ...l, villages: own.length, contractor: own[0]?.contractor ?? null }
    }).filter((l) => l.villages).sort((a, b) => a.due_days - b.due_days)
    return { authority, sla_days: 2, area: [], regions: [{ id: 8, name: 'Region 8' }], contractors: CONTRACTORS, counts: {}, letters, rows, recoveries }
  }

  sheet() {
    const rows = [['Village code', 'Site', ...TECHS], ...this.cases.ICT.slice(0, 40).map((c) => [c.village_code, c.site_code, 'OK', 'OK', 'OK'])]
    return { sheet: 'Villages', columns: ['A', 'B', 'C', 'D', 'E'], rows, truncated: false }
  }

  // ---- Changing ----
  correct(id, body, user) {
    const [c, f] = this.all().flatMap((x) => (x.past ?? []).map((p) => [x, p])).find(([, p]) => p.submission_id === id)
    const changes = TECHS.filter((t) => f.techs[t] !== body.techs[t]).map((t) => ({ name: t, from: f.techs[t], to: body.techs[t] }))
    const line = { by: user.full_name, title: `Corrected by ${user.full_name}`, date: dayAgo(0), sub: 'UEP', note: body.reason, changes, dot: 'corrected' }
    Object.assign(f, { techs: body.techs, category: body.category, owner: body.owner, comment: body.comment, corrected: [...(f.corrected ?? []), line] })
    c.techs = { ...c.techs, ...body.techs }
    c.state = Object.values(c.techs).includes('rejected') ? 'rejected' : 'approved'
    return { ok: true }
  }

  resolve({ authority, lines }, user) {
    const rows = this.inbox(authority, {}, user).rows
    const villages = []
    const refused = []
    for (const line of lines) {
      const [site, code] = latin(line).trim().split(/[-\s]+/)
      const row = rows.find((r) => r.site_code.toLowerCase() === site?.toLowerCase() && r.village_code === code)
      if (!row) refused.push({ line, reason: 'not found' })
      else if (row.in_validation) refused.push({ line, reason: 'waiting for check' })
      else villages.push(row)
    }
    return { villages, refused }
  }

  recover(c, comment, user) {
    const at = daysAgo(0)
    if (['PM', 'Coordinator'].includes(user.role.name)) return this.backToContractor(c, comment)
    c.recovery = { status: 'waiting', event_id: this.nextId++, by: user.full_name, at, comment, files: [] }
    return c.steps.push(step('recovered', `Recovered by ${user.full_name}`, at, { note: comment }))
  }

  backToContractor(c, note) {
    Object.assign(c, { state: 'waiting', filled: true, recovered: true, category: null, owner: null, recovery: null, days: 0 })
    c.techs = Object.fromEntries(Object.entries(c.techs).map(([tech, state]) => [tech, state === 'rejected' ? 'waiting' : state]))
    c.steps.push(step('fixed', 'Recovered, back to the contractor', daysAgo(0), { note }))
  }

  update(body, user) {
    const list = this.cases[body.authority]
    const find = (id) => list.find((c) => c.village_id === id)
    for (const id of body.village_ids ?? []) {
      const c = find(id)
      if (body.choice === 'waiting') this.recover(c, body.comment, user)
      else {
        c.comment = { text: body.comment, by: user.full_name, at: daysAgo(0) }
        c.steps.push(step('comment', `Comment · ${user.full_name}`, daysAgo(0), { note: body.comment }))
      }
    }
    if (!body.items) return { ok: true }
    const letterId = `n${this.nextId++}`
    this.letters[body.authority].push({ id: letterId, number: body.letter_no, date: body.letter_date, due: 2, evidence: [] })
    for (const item of body.items) {
      const c = find(item.village_id)
      const filed = {
        submission_id: this.nextId++, version: 1, letter_id: letterId, status: 'waiting', filed_at: daysAgo(0), filed_by: user.full_name,
        techs: item.techs, category: item.category, owner: item.owner ?? reasonOf(item.category)?.owner_role ?? null, comment: item.comment ?? body.comment,
      }
      c.returned = null
      if (user.role.name === 'Contractor') c.submission = filed
      else this.land(body.authority, c, filed)
    }
    return { ok: true }
  }

  /** The letter's result becomes the village's. */
  land(authority, c, f) {
    const at = daysAgo(0)
    c.techs = { ...c.techs, ...f.techs }
    c.past = [{ ...f, status: 'confirmed' }, ...(c.past ?? [])]
    Object.assign(c, { submission: null, filled: true, recovered: false, recovery: null, days: 0 })
    if (Object.values(c.techs).includes('rejected')) {
      Object.assign(c, { state: 'rejected', category: f.category, owner: f.owner, rejected: { comment: f.comment, at: at.slice(0, 10) } })
      c.steps.push(step('rejected', `Rejected · ${reasonOf(f.category).label}`, at, { note: f.comment }))
    } else if (Object.values(c.techs).every((state) => state === 'approved')) {
      c.state = 'approved'
      c.steps.push(step('approved', `Approved by ${authority}`, at))
    }
  }

  basket(caseId, { category, owner, comment }) {
    const c = this.all().find((x) => x.case_id === caseId)
    Object.assign(c, { category, owner, comment: comment ? { text: comment, by: 'PM', at: daysAgo(0) } : c.comment })
    return { ok: true }
  }

  reviewLetters({ authority, decision, items, shared_reason: why }, user) {
    for (const item of items) {
      const c = this.cases[authority].find((x) => x.submission?.submission_id === item.submission_id)
      const f = { ...c.submission, ...(item.category ? { category: item.category, owner: item.owner, comment: item.comment ?? c.submission.comment } : {}) }
      if (decision === 'confirm') { this.land(authority, c, f); continue }
      const letter = this.letterOf(authority, f.letter_id)
      c.past = [{ ...f, status: 'returned', review_comment: why }, ...(c.past ?? [])]
      c.submission = null
      c.returned = {
        by: user.full_name, role: user.role.name, at: daysAgo(0), reason: why, round: 1, techs: f.techs, category: f.category, owner_role: f.owner,
        letter_no: letter.number, letter_date: letter.date, comment: f.comment,
      }
    }
    return { ok: true, decided: items.length }
  }

  reviewRecoveries({ case_ids: ids, decision, reason: why }, user) {
    for (const id of ids) {
      const c = this.all().find((x) => x.case_id === id)
      if (decision === 'approve') { this.backToContractor(c, `Approved by ${user.full_name}`); continue }
      c.recovery = { status: 'returned', event_id: this.nextId++, by: user.full_name, at: daysAgo(0), comment: why, files: [] }
      c.steps.push(step('recovery_returned', `Sent back by ${user.full_name}`, daysAgo(0), { note: why }))
    }
    return { ok: true, decided: ids.length }
  }
}

const EMAIL = {
  from: 'CRA Region 8 <region8@cra.example>', to: 'Huawei <office@contractor.example>', cc: null, date: '2026-10-12T09:30:00+03:30', subject: 'CRA acceptance, S1102',
  text_body: 'The villages below are accepted for 3G and 4G.\n\n2316004\n2316010\n2316016',
  attachments: [{ index: 0, filename: 'cra-scan.pdf', content_type: 'application/pdf', size_bytes: 120000, kind: 'pdf' }],
}

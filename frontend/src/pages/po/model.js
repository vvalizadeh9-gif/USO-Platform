/** The figures of the PO calculation page. Money is a whole number of rial. */
const MONTHS = ['Farvardin', 'Ordibehesht', 'Khordad', 'Tir', 'Mordad', 'Shahrivar', 'Mehr', 'Aban', 'Azar', 'Dey', 'Bahman', 'Esfand']
const PER_YEAR = 100
const BILLION = 1e9

export const CATEGORIES = ['A', 'B', 'C']
export const SCOPES = { SA: 'SA', F: 'Foundation', CWC: 'CW completion', TI: 'TI' }
export const KINDS = [
  { key: 'classic', name: 'Classic', hint: 'Whole new site' },
  { key: 'classic_star', name: 'Classic star', hint: 'New site without SA' },
  { key: 'domain', name: 'Domain', hint: 'SA, CW or TI alone' },
  { key: 'ti_update', name: 'TI update', hint: 'New price for TI of 2025 orders' },
]

export const monthName = (month) => `${MONTHS[(month % PER_YEAR) - 1]} ${Math.floor(month / PER_YEAR)}`
export const monthsOf = (jobs) => [...new Set(jobs.map((j) => j.month))].sort((a, b) => b - a)
export const billion = (rial) => (rial / BILLION).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const rialText = (rial) => rial.toLocaleString('en-US')
export const dayText = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
export const kindName = (key) => KINDS.find((k) => k.key === key).name

/** What is bought, in words: CW is foundation and completion together. */
export function scopeText(scopes) {
  if (scopes.length === Object.keys(SCOPES).length) return 'Whole site'
  const both = scopes.includes('F') && scopes.includes('CWC')
  const words = both ? scopes.filter((s) => s !== 'CWC').map((s) => (s === 'F' ? 'CW' : s)) : scopes.map((s) => SCOPES[s])
  return words.join(' + ')
}

/** One job with the contractor's terms and the tower that a person chose for it. */
export function priced(job, { terms, towers, data }) {
  const term = terms[job.supplier] ?? {}
  const tower = job.tower in data.towers ? job.tower : towers[job.site]
  const category = job.forced ?? term.category ?? null
  const update = job.kind === 'ti_update'
  const bonus = !update && Boolean(term.bonus)
  const base = job.prices[category] ?? (tower && category && !update ? Math.round(data.towers[tower][category] * job.factor * job.share) : null)
  const amount = base == null ? null : Math.round(base * (bonus ? 1 + data.bonus : 1))
  return { ...job, tower, category, bonus, base, amount, missing: [!tower && 'tower', !category && 'category'].filter(Boolean) }
}

export const isDue = (job) => job.status === 'new' || job.status === 'partly'
/** Ready for a PO: due, priced, and with nothing to check first. */
export const isReady = (job) => isDue(job) && job.amount != null

export function listsOf(jobs, month) {
  return {
    due: jobs.filter((j) => j.month === month && j.status !== 'issued'),
    earlier: jobs.filter((j) => j.month < month && j.status !== 'issued'),
    issued: jobs.filter((j) => j.month === month && j.status === 'issued'),
  }
}

export const sumOf = (jobs) => jobs.filter(isReady).reduce((sum, j) => sum + j.amount, 0)

/** The six IFS lines of a job. The last one takes the rounding. */
export function linesOf(job, paid) {
  const lines = job.lines.map((line) => ({
    text: line.text.replace('{category}', job.category).replace('{paid}', job.bonus ? paid.bonus : paid.advance).replace('{tower}', () => towerText(job.tower)),
    amount: Math.round(job.amount * line.share),
  }))
  if (lines.length) lines[lines.length - 1].amount += job.amount - lines.reduce((sum, l) => sum + l.amount, 0)
  return lines
}

const towerText = (tower) => (/^\d+$/.test(tower) ? `GF-SS3-${tower}` : `GF-${tower.slice(0, -2)}-${tower.slice(-2)}`)

/** Why a job is not simply new, in a few words. */
export function noteOf(job) {
  if (job.status === 'issued') return `Order ${job.bought[job.bought.length - 1]?.orders.join(', ')}`
  if (job.notes.includes('sa open')) return 'SA not ordered'
  if (job.notes.includes('unfinished')) return 'Partly ordered'
  if (job.status === 'partly') return `${scopeText(job.scopes.filter((s) => !job.left.includes(s)))} bought`
  return 'Not in IFS'
}

/** What a person has to look at before this PO, or null. */
export function checkOf(job) {
  if (job.notes.includes('sa open')) return 'The main PO is for 95% of the site, and nobody got the 5% of SA. Check who did the SA, or if MTN did it.'
  if (job.notes.includes('unfinished')) return 'Only part of the milestones was ordered, mostly from another contractor. Check what is left for the new one.'
  return null
}

/** The site IDs in any pasted text, each once. */
export const sitesIn = (text) => [...new Set(text.toUpperCase().match(/\b[A-Z]{1,2}\d{4}\b/g) ?? [])]

/** The four scopes of one site: bought, due, waiting, or a gap from before 1405. */
export function siteCheck(code, data, jobs) {
  const site = data.sites[code]
  if (!site) return null
  const own = jobs.filter((j) => j.site === code && j.status !== 'issued')
  const scopes = Object.keys(SCOPES).map((scope) => {
    const bought = site.bought.filter((b) => b.type !== 'delta' && b.scopes.includes(scope)), last = bought[bought.length - 1]
    if (last) return { scope, state: 'bought', text: `${last.supplier}, order ${last.orders.join(', ')}, ${dayText(last.day)}` }
    const job = own.find((j) => j.kind !== 'ti_update' && j.left.includes(scope))
    if (job) return { scope, state: 'due', text: `${job.supplier}, since ${dayText(job.day)}` }
    const waiting = site.waiting.find(([scopes_]) => scopes_.includes(scope))
    if (waiting) return { scope, state: 'waiting', text: `Not due yet, waits for ${waiting[1] === 'CP' ? 'the foundation (CP)' : waiting[1]}` }
    return { scope, state: 'none', text: 'No order in IFS, and not due in 1405' }
  })
  return { code, ...site, scopes, jobs: own, twice: data.repeats.filter((r) => r.site === code) }
}

/** The rows of the Excel file: one sheet of IFS lines, one of sites. */
export function sheetsOf(jobs, paid) {
  const ready = jobs.filter(isReady)
  return [
    {
      name: 'PO lines',
      rows: [['PR group', 'Site ID', 'Supplier', 'Description', 'Amount (rial)'],
        ...ready.flatMap((j) => linesOf(j, paid).map((l) => [kindName(j.kind), j.site, j.supplier, l.text, l.amount]))],
    },
    {
      name: 'Sites',
      rows: [['PR group', 'Site ID', 'Province', 'Region', 'Supplier', 'To buy', 'Due on', 'Tower', 'Category', 'No advance payment', 'Amount (rial)', 'IFS check'],
        ...ready.map((j) => [kindName(j.kind), j.site, j.province, j.region, j.supplier, scopeText(j.left), j.day, j.tower, j.category, j.bonus ? 'Yes' : 'No', j.amount, noteOf(j)])],
    },
  ]
}

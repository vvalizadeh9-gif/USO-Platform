/** The sites a CPM file changed, by how far each has come. No React here. */

/** Before on air a change is taken over at once; on air a PM decides. In the order of the work. */
const EARLY = [['design', 'Design'], ['survey', 'Site survey'], ['digging', 'Digging'], ['foundation', 'Foundation and curing'], ['tower', 'Tower installation']]
const ON_AIR = ['on_air', 'On air']
const STAGES = [...EARLY, ON_AIR]
const ORDER = STAGES.map(([key]) => key)
const NAMES = Object.fromEntries(STAGES)

export const stageName = (key) => NAMES[key]
/** The steps on the way of a site at `key`. */
export const stepsOf = (key) => STAGES.map(([k, name], i) => ({ key: k, name, state: i < ORDER.indexOf(key) ? 'did' : k === key ? 'now' : '' }))

/** The two lists of the page, and the parts of each. */
export const GROUPS = { early: 'Before on air', live: 'On air' }
export const groupOf = (site) => (site.stage === ON_AIR[0] ? 'live' : 'early')
export const partOf = (site) => (groupOf(site) === 'early' ? site.stage : !site.asks ? 'free' : site.answer === null ? 'open' : 'answered')
export const isOpen = (site) => partOf(site) === 'open'
const LIVE_PARTS = [['open', 'Need your answer'], ['answered', 'Answered'], ['free', 'No answer needed']]
const PART_NAMES = { ...NAMES, ...Object.fromEntries(LIVE_PARTS) }
export const partName = (part, canAnswer) => (part === 'open' && !canAnswer ? 'Wait for the PM' : PART_NAMES[part])

/** How many sites of a group stand in each part of it. */
export function partsOf(sites, group) {
  const parts = group === 'early' ? EARLY : LIVE_PARTS
  return parts.map(([key]) => ({ key, count: sites.filter((s) => partOf(s) === key).length })).filter((p) => p.key !== 'free' || p.count)
}

const byStage = (a, b) => ORDER.indexOf(a.stage) - ORDER.indexOf(b.stage) || a.site_code.localeCompare(b.site_code)
const words = (site) => [site.site_code, ...site.villages.flatMap((v) => [v.name, v.code])].join(' ').toLowerCase()
export const inList = (sites, { group, part, find }) => sites.filter((s) => groupOf(s) === group && (!part || partOf(s) === part) && words(s).includes(find.trim().toLowerCase())).sort(byStage)

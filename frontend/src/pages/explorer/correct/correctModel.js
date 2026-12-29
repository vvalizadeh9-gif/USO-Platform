// Correct record: the draft, what it changes, and what still stops the save.
// A blank value of the draft keeps what the record has.
import { provinceName } from '../../../lib/provinceNames'
import { AUTHORITIES, DT_NAMES, SITE_FIELDS, TECHS, VILLAGE_FIELDS } from './fields'

const blankSide = () => ({ ids: [], picks: {}, no: '', date: '', category: '', owner: '', comment: '' })
/** `uploads`: the new files (see uploads.js). `gone`: files taken away, as
 * 'ict:<key>', 'cra:<key>' or 'report:<village>'. */
export const blankDraft = () => ({ dt: {}, site: {}, village: {}, ict: blankSide(), cra: blankSide(), uploads: [], gone: [], reason: '' })

const text = (value) => (Array.isArray(value) ? value.join(', ') : String(value ?? ''))
export const shown = (value, key) => (key === 'province' ? provinceName(value) : text(value)) || 'Empty'

function plain(part, names, sites, values, read) {
  return Object.entries(values).flatMap(([key, to]) => sites
    .filter((s) => text(read(s)[key].value) !== text(to))
    .map((s) => ({ part, key, site: s.id, name: names[key], from: shown(read(s)[key].value, key), to: shown(to, key), value: to })))
}
const namesOf = (fields) => Object.fromEntries(fields.map((f) => [f.key, f.label]))
const SITE_NAMES = namesOf(SITE_FIELDS), VILLAGE_NAMES = namesOf(VILLAGE_FIELDS)

export const isTested = (site, draft) => (draft.dt.result ?? site.dt.result.value) === 'Done'
export const villagesOf = (sites, draft) => sites.filter((s) => isTested(s, draft)).flatMap((s) => s.villages.map((v) => ({ ...v, site: s.id, siteCode: s.code })))

const say = (techs) => {
  const words = TECHS.filter((t) => techs[t]).map((t) => [t, techs[t]])
  return new Set(words.map(([, w]) => w)).size === 1 ? words[0][1] : words.map(([t, w]) => `${t} ${w}`).join(', ')
}

/** What is asked for one village: what it has, with the picks and the form. */
function wanted(was, d) {
  if (!Object.keys(d.picks).length) return { ...was, techs: { ...was.techs } }
  const techs = Object.fromEntries(Object.entries(was.techs).map(([t, r]) => [t, d.picks[t] ?? r]))
  const bad = Object.values(techs).includes('Rejected'), waits = Object.values(techs).every((r) => r === 'Waiting')
  return { techs, no: waits ? '' : d.no.trim(), date: waits ? '' : d.date, category: bad ? d.category : '', owner: bad ? d.owner : '', comment: bad ? d.comment.trim() : '' }
}

const cardsOf = (draft, slot) => draft.uploads.filter((c) => c.slot === slot && c.status === 'ready')
const named = (files) => files.map((f) => f.name).join(', ')

/** Every file of the villages' letters, once, with a village's site and id to open it. */
export function lettersOf(villages, part) {
  const all = villages.flatMap((v) => v[part].files.map((f) => [f.key, { ...f, site: v.site }]))
  return [...new Map(all).values()]
}

function sideChanges(part, sites, draft, lists) {
  const d = draft[part], name = part.toUpperCase(), added = cardsOf(draft, part)
  const owner = (role) => lists?.owners.find((o) => o.value === role)?.label ?? role
  return villagesOf(sites, draft).filter((v) => d.ids.includes(v.id)).flatMap((v) => {
    const was = v[part], next = wanted(was, d), waits = Object.values(next.techs).every((r) => r === 'Waiting')
    const kept = waits ? [] : was.files.filter((f) => !draft.gone.includes(`${part}:${f.key}`))
    const removed = was.files.filter((f) => !kept.includes(f)), add = waits ? [] : added
    const value = { techs: next.techs, no: next.no, date: next.date, category: next.category, owner: next.owner, comment: next.comment,
      files: { remove: waits ? [] : removed.map((f) => f.id), add: add.map((c) => c.token) } }
    return [
      ['', say(was.techs), say(next.techs)], [' letter', was.no, next.no], [' letter date', was.date, next.date],
      [' reason', was.category, next.category], [' owner', owner(was.owner), owner(next.owner)], [' comment', was.comment, next.comment],
      [' files', named(was.files), named([...kept, ...add])],
    ].filter(([what, from, to]) => from !== to || (what === ' files' && add.length))
      .map(([what, from, to]) => ({ part, site: v.site, village: v.id, name: `${name}${what}, ${v.code}`, from: shown(from), to: shown(to), value }))
  })
}

function reportChanges(sites, draft) {
  return sites.flatMap((s) => s.villages.flatMap((v) => {
    const slot = `report:${v.id}`, [card] = cardsOf(draft, slot), gone = draft.gone.includes(slot) && v.report
    if (!card && !gone) return []
    return [{ part: 'report', site: s.id, village: v.id, name: `SSV report, ${v.code}`, from: shown(v.report?.name), to: shown(card?.name),
      value: { add: card?.token ?? null, remove: Boolean(v.report) } }]
  }))
}

/** A day belongs to Done and a problem to Problematic: with another result
 * their hidden fields say nothing. */
function driveTestEdits(sites, draft) {
  const { date, category, ...rest } = draft.dt
  const is = (result) => sites.every((s) => (draft.dt.result ?? s.dt.result.value) === result)
  return { ...rest, ...(date !== undefined && is('Done') ? { date } : {}), ...(category !== undefined && is('Problematic') ? { category } : {}) }
}

/** Every change in words, with its value for the server. */
export function changesOf(sites, draft, lists) {
  const villages = Object.entries(draft.village).flatMap(([id, values]) => {
    const site = sites.find((s) => s.villages.some((v) => v.id === Number(id))), v = site.villages.find((x) => x.id === Number(id))
    return plain('village', VILLAGE_NAMES, [site], values, () => v.info).map((c) => ({ ...c, village: v.id, name: `${c.name}, ${v.code}` }))
  })
  return [
    ...plain('dt', DT_NAMES, sites, driveTestEdits(sites, draft), (s) => s.dt), ...reportChanges(sites, draft),
    ...AUTHORITIES.flatMap((a) => sideChanges(a, sites, draft, lists)),
    ...plain('site', SITE_NAMES, sites, draft.site, (s) => s.site), ...villages,
  ]
}

/** The changes for the server: one for each value, though a result shows as many lines. */
export const wireOf = (changes) => [...new Map(changes.map(({ part, site, village, key, value }) =>
  [[part, site, village, key].join(), { part, site, village, key, value }])).values()]

const picked = (d) => Object.values(d.picks)
function sideProblems(d) {
  if (!d.ids.length) return picked(d).length ? { ids: 'Tick the villages first.' } : {}
  if (!picked(d).length) return {}
  const out = {}
  if (picked(d).some((r) => r !== 'Waiting')) {
    if (!d.no.trim()) out.no = 'Write the letter number.'
    if (!d.date) out.date = 'Write the letter date.'
  }
  if (picked(d).includes('Rejected')) {
    if (!d.category) out.category = 'Pick a reason.'
    else if (!d.owner) out.owner = 'Pick an owner.'
    if (!d.comment.trim()) out.comment = 'Write why it is rejected.'
  }
  return out
}

/** A file on its way, or one that could not be used, stops the save. */
function fileProblem(draft, owns) {
  const cards = draft.uploads.filter((c) => owns(c.slot))
  if (cards.some((c) => c.status === 'uploading')) return { files: 'Wait until the file is uploaded.' }
  return cards.some((c) => c.status === 'error') ? { files: 'Remove the file that was not accepted.' } : {}
}

/** Everything that stops the save, by part. */
export function problemsOf(sites, draft) {
  const dt = {}, now = (key) => draft.dt[key] ?? (sites.length === 1 ? sites[0].dt[key].value : '')
  if (draft.dt.result === 'Done' && !now('date')) dt.date = 'Write the drive test date.'
  if (draft.dt.result === 'Problematic' && !now('category')) dt.category = 'Pick a problem.'
  if (['Done', 'Ongoing'].includes(draft.dt.result) && sites.some((s) => !(draft.dt.contractor ?? s.dt.contractor.value))) dt.contractor = 'Pick a contractor.'
  const site = draft.site.technology?.length === 0 ? { technology: 'Pick one at least.' } : {}
  const answer = (part) => ({ ...sideProblems(draft[part]), ...fileProblem(draft, (slot) => slot === part) })
  const all = { dt: { ...dt, ...fileProblem(draft, (slot) => slot.startsWith('report:')) }, site, ict: answer('ict'), cra: answer('cra') }
  return Object.fromEntries(Object.entries(all).filter(([, p]) => Object.keys(p).length))
}

/** What the drive test correction does to other work, in one line each. */
export function effectsOf(sites, draft) {
  const out = [], to = draft.dt.contractor
  const moved = sites.filter((s) => to && s.dt.contractor.value !== to)
  const open = moved.flatMap((s) => s.villages).reduce((n, v) => n + ['ict', 'cra'].filter((a) => Object.values(v[a].techs).some((t) => t !== 'Approved')).length, 0)
  if (moved.length && open) out.push(`${open} open ICT and CRA ${open === 1 ? 'result moves' : 'results move'} to ${to}.`)
  else if (moved.length) out.push(`${to} sees ${moved.length === 1 ? 'this site' : 'these sites'} from now on.`)
  const undone = sites.filter((s) => s.dt.result.value === 'Done' && draft.dt.result && draft.dt.result !== 'Done')
  if (undone.length) out.push('ICT and CRA stop until the drive test is done again. Their history stays.')
  return out
}

// The rules Status draws by (UEP-76).
import { nextSort, sortRows } from '../../../components/insights-kit/tableSort'
import { describe, expect, it } from 'vitest'
import { national, status } from '../../../../e2e/statusFixtures.js'
import {
  OTHERS, STOPS, columnsOf, groupOf, groupOptions, legendOf, measureOf, measuresFor, panelFilters, parseScope,
  rankingOf, reasonsOf, scopeText, totalsOf, viewOf, viewsFor, waitingOf, wordsOf,
} from './model'

const sum = (list) => list.reduce((a, b) => a + b, 0)
const staff = status('', 'staff')
const own = status('', 'contractor')
const [DT, ICT] = STOPS
const row = (label, state, sites, ages = {}) => ({ label, state, sites, villages: sites * 2, ages })

describe('views', () => {
  it('open on the first for an old or unknown tab, and name the third by role', () => {
    expect([viewOf('holders'), viewOf('month'), viewOf(null)]).toEqual(['holders', 'why', 'why'])
    expect(viewsFor(false).map((v) => v.label)).toEqual(['Why not done', 'Who holds it', 'Against national', 'Missing approvals'])
    expect(viewsFor(false, false)).toHaveLength(3)
    expect(viewsFor(true)[2].label).toBe('By province')
  })
})

describe('totals', () => {
  it('are six steps, villages first, with the share of the step before', () => {
    const totals = totalsOf(staff.chain, false)
    expect(totals.map((t) => t.name)).toEqual(['Total villages', 'On air', 'Drive-tested', 'ICT approved', 'CRA approved', 'Accepted'])
    expect(totals.map((t) => t.approval)).toEqual([false, false, false, true, true, true])
    expect(totals[0]).toMatchObject({ value: 11476, second: '6,040 sites', percent: null, tip: null })
    expect(totals[1].percent).toBe(86)
    expect(totals[1].label).toBe('On air: 9,899 villages, 5,210 sites, 86% of all sites. Show details')
    expect(totals[1].tip.rows).toEqual([{ label: '5,210 of 6,040 sites', value: '86%' }])
  })

  it('are five for a contractor, from what is assigned to it', () => {
    const totals = totalsOf(own.chain, true)
    expect(totals.map((t) => t.name)).toEqual(['Assigned to you', 'Drive-tested', 'ICT approved', 'CRA approved', 'Accepted'])
    expect(totals[1].label).toMatch(/of your sites/)
  })
})

describe('reasons', () => {
  it('are one list, largest first; more than eight are seven and Others', () => {
    const lines = reasonsOf(staff.columns.dt, 'sites')
    expect(lines).toHaveLength(8)
    expect(lines[0]).toMatchObject({ name: 'Not started', mark: 'notFiled', n: 412 })
    const others = lines[7]
    expect(others).toMatchObject({ key: OTHERS, name: 'Others', n: 272, mark: 'waiting' })
    expect(others.reasons).toEqual(['Ongoing (from CPM)', 'Waiting for re-check', 'Handed back', 'Permit', 'Waiting for review', 'Access road'])
    expect(others.tip.rows.map((r) => r.label)).toEqual(others.reasons)
    expect(sum(lines.map((l) => l.n))).toBe(staff.columns.dt.pending.sites)
  })

  it('keep eight as they are', () => {
    const rows = Array.from({ length: 8 }, (_, i) => row(`Reason ${i}`, 'og', 10 + i))
    expect(reasonsOf({ rows }, 'sites').map((l) => l.key)).not.toContain(OTHERS)
  })

  it('say how many more Others holds than its tooltip lists', () => {
    const rows = Array.from({ length: 20 }, (_, i) => row(`Reason ${String(i).padStart(2, '0')}`, 'pr', 5))
    const others = reasonsOf({ rows }, 'sites')[7]
    expect(others.mark).toBe('rejected')
    expect(others.tip.rows).toHaveLength(9)
    expect(others.tip.rows[8].label).toBe('and 5 more')
  })

  it('add up one reason that two owners hold', () => {
    const rows = [row('Coverage', 'pr', 3, { lt_1m: 3 }), row('Coverage', 'pr', 4, { lt_1m: 1, no_date: 3 })]
    expect(reasonsOf({ rows }, 'villages')).toMatchObject([{ name: 'Coverage', n: 14, ages: { pr: { lt_1m: 4, no_date: 3 } } }])
  })
})

describe('waiting time', () => {
  const lines = reasonsOf(staff.columns.dt, 'sites')
  const words = wordsOf(DT, false)

  it('is split by state, and keeps what has no date in a last column', () => {
    const bands = waitingOf(lines, words)
    expect(bands.map((b) => b.short)).toEqual(['< 1 mo', '1–3 mo', '3–6 mo', '> 6 mo', 'No date'])
    expect(sum(bands.at(-1).parts.map((p) => p.n))).toBe(21)
    expect(sum(bands.flatMap((b) => b.parts.map((p) => p.n)))).toBe(staff.columns.dt.pending.sites)
    expect(bands[0].parts.map((p) => p.label)).toEqual(['Ongoing', 'Problematic', 'Not started'])
  })

  it('of one reason is that reason only', () => {
    const bands = waitingOf([lines[0]], words)
    expect(bands.every((b) => b.parts.every((p) => p.mark === 'notFiled'))).toBe(true)
    expect(sum(bands.flatMap((b) => b.parts.map((p) => p.n)))).toBe(412)
  })

  it("uses a contractor's own words for its drive tests", () => {
    expect(legendOf(wordsOf(DT, true), () => true).map((l) => l.label)).toEqual(['Waiting for you', 'Handed in'])
    expect(legendOf(wordsOf(ICT, true), (state) => state !== 'ns').map((l) => l.label)).toEqual(['Waiting', 'Rejected'])
  })
})

describe('groupings', () => {
  it("leave out the scope's own kind, and start by province, or by contractor inside one", () => {
    const inProvince = { lens: 'province', key: 'x' }
    expect(groupOptions(staff.groupings, null).map((o) => o.label)).toEqual(['By province', 'By CRA region', 'By contractor', 'By coordinator', 'By regional manager'])
    const options = groupOptions(staff.groupings, inProvince)
    expect(options.map((o) => o.value)).not.toContain('province')
    expect(groupOf('province', options, inProvince)).toBe('contractor')
    expect(groupOf('rm', options, inProvince)).toBe('rm')
    expect(groupOf('nonsense', groupOptions(staff.groupings, null), null)).toBe('province')
  })
})

describe('sorting', () => {
  const rows = [{ label: 'Qom', dt: 1 }, { label: 'Fars', dt: 9 }, { label: 'Ilam', dt: 1 }]
  it('is largest first, ties by name, and turns round', () => {
    expect(sortRows(rows, { key: 'dt', dir: -1 }).map((r) => r.label)).toEqual(['Fars', 'Ilam', 'Qom'])
    expect(sortRows(rows, { key: 'name', dir: 1 }).map((r) => r.label)).toEqual(['Fars', 'Ilam', 'Qom'])
    expect(nextSort({ key: 'dt', dir: -1 }, 'dt')).toEqual({ key: 'dt', dir: 1 })
    expect(nextSort({ key: 'dt', dir: -1 }, 'ict')).toEqual({ key: 'ict', dir: -1 })
    expect(nextSort({ key: 'dt', dir: -1 }, 'name')).toEqual({ key: 'name', dir: 1 })
  })
})

describe('against national', () => {
  const rate = (count, of) => ({ full: { unit: 'villages', count, of, pct: of ? (count * 100) / of : null } })
  const member = (label, count, of) => ({ key: label, label, named: true, measures: rate(count, of) })
  const data = {
    low_sample_threshold: 10, national: rate(600, 1000),
    rows: [member('Behind', 40, 100), member('Ahead', 90, 100), member('Few', 9, 9), member('Near', 598, 1000), member('Empty', 0, 0)],
  }

  it('ranks highest first, with too few to compare last', () => {
    const { goal, rows } = rankingOf(data, 'full')
    expect(goal).toBe(60)
    expect(rows.map((r) => [r.name, r.few])).toEqual([['Ahead', false], ['Near', false], ['Behind', false], ['Few', true], ['Empty', true]])
    expect(rows.at(-1).percent).toBe('–')
  })

  it('counts how many more are needed, and calls the same rounded rate even', () => {
    const missing = Object.fromEntries(rankingOf(data, 'full').rows.map((r) => [r.name, r.missing]))
    expect(missing).toEqual({ Ahead: 0, Near: 0, Behind: 20, Few: 0, Empty: 0 })
  })

  it('compares a contractor with nobody', () => {
    const { goal, rows } = rankingOf(national('http://x/?group_by=province', 'contractor'), 'full')
    expect(goal).toBeNull()
    expect(rows.some((r) => r.few || r.missing)).toBe(false)
    expect(measuresFor(true).map((m) => m.value)).not.toContain('onair')
    expect([measureOf('onair', true), measureOf('ict', true), measureOf(null, false)]).toEqual(['full', 'ict', 'full'])
  })

  it('fills columns of at most eleven', () => {
    const sizes = (n) => columnsOf(Array.from({ length: n }, (_, i) => i)).map((c) => c.length)
    expect([sizes(31), sizes(11), sizes(12), sizes(4)]).toEqual([[11, 11, 9], [11], [6, 6], [4]])
  })
})

describe('the panel and the scope', () => {
  it('replace the reasons of Others by the one that was opened', () => {
    const base = [{ key: 'col', value: 'dt' }, { key: 'reason', value: 'A' }, { key: 'reason', value: 'B' }]
    expect(panelFilters({ base, path: [] })).toEqual(['col:dt', 'reason:A', 'reason:B'])
    expect(panelFilters({ base, path: [{ key: 'reason', value: 'B' }, { key: 'rm', value: 'N' }] })).toEqual(['col:dt', 'reason:B', 'rm:N'])
  })

  it('read and write ?scope=', () => {
    expect(parseScope('rm:A: B')).toEqual({ lens: 'rm', key: 'A: B' })
    expect([parseScope('country'), parseScope(null), parseScope('odd')]).toEqual([null, null, null])
    expect(scopeText({ lens: 'rm', key: 'A' })).toBe('rm:A')
  })
})

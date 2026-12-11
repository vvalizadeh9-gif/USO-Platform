import { describe, expect, it } from 'vitest'
import {
  fmtGap,
  gapPoints,
  insightsNote,
  isFutureMonth,
  legacyKpiTarget,
  ownerColumn,
  parseMonthParam,
  parseScopeValue,
  pendingOf,
  rankLabel,
  rankRows,
  scopeValue,
} from './model'

describe('old Roles performance links (UEP-48)', () => {
  it.each([
    ['daybook', '?period=week&lens=contractor', '/reports/daybook?period=week&lens=contractor'],
    ['status', '?scope=rm:Nobakht', '/reports/status?scope=rm%3ANobakht'],
    ['ranking', '?mode=points', '/reports/ranking?mode=points'],
    ['map', '', '/reports/map'],
    ['month', '?month=1405-07', '/reports/month-book?month=1405-07'],
    ['mapping', '', '/admin/province-owners'],
    [undefined, '', '/reports/status'],
    ['performance', '?x=1', '/reports/status?x=1'],
  ])('sends %s%s to %s', (tab, search, want) => {
    expect(legacyKpiTarget(tab, search)).toBe(want)
  })

  it('folds Area\'s lens and key into scope and opens Against national', () => {
    expect(legacyKpiTarget('area', '?lens=rm&key=Nobakht&measure=dt'))
      .toBe('/reports/status?measure=dt&scope=rm%3ANobakht&tab=national')
    expect(legacyKpiTarget('area', '?lens=country&key=Whole+country')).toBe('/reports/status?tab=national')
  })

  it('names the scope in the breadcrumb', () => {
    expect(insightsNote({ role: { name: 'PM' } })).toBe('as of today')
    expect(insightsNote({ role: { name: 'Coordinator' } })).toBe('your provinces · as of today')
  })
})

describe('owner columns', () => {
  const entries = [
    { name: 'A', now: 6 }, { name: 'B', now: 3 }, { name: 'C', now: 1 },
    { name: 'D', now: 0 }, { name: 'E', now: 0 }, { name: 'Unattributed', now: 2 },
  ]

  it('colours the top two only, and puts Unattributed last', () => {
    const { listed } = ownerColumn(entries, 12)
    expect(listed.map((o) => [o.name, o.rank])).toEqual([
      ['A', 1], ['B', 2], ['C', 'rest'], ['Unattributed', 'none'],
    ])
  })

  it('collapses owners with none, and the top two share', () => {
    const { none, topTwo } = ownerColumn(entries, 12)
    expect(none).toEqual(['D', 'E'])
    expect(topTwo).toBe(75)
  })

  it('adds up to the total', () => {
    const { listed } = ownerColumn(entries, 12)
    expect(listed.reduce((sum, o) => sum + o.count, 0)).toBe(12)
  })
})

describe('the ranking against national', () => {
  const row = (name, rate, low = false) => ({
    name, low_sample: low, measures: { full: { count: 1, rate } },
  })

  it('puts the furthest behind first, ties by name, not-compared last', () => {
    const { compared, low, behind } = rankRows(
      [row('Yazd', 60), row('Qom', 40), row('Ilam', 40), row('Zanjan', 10, true), row('Fars', 51)],
      'full', 51,
    )
    expect(compared.map((r) => r.name)).toEqual(['Ilam', 'Qom', 'Fars', 'Yazd'])
    expect(compared.map((r) => r.gap)).toEqual([-11, -11, 0, 9])
    expect(low.map((r) => r.name)).toEqual(['Zanjan'])
    expect(behind).toBe(2)
  })

  it('writes the gap signed, red only when worse', () => {
    expect(fmtGap(gapPoints(40, 51))).toEqual({ text: '−11 pts', tone: 'worse' })
    expect(fmtGap(4)).toEqual({ text: '+4 pts', tone: 'better' })
    expect(fmtGap(0)).toEqual({ text: '±0', tone: 'flat' })
  })

  it('labels a bar in words', () => {
    expect(rankLabel('Qazvin', 40, 51)).toBe('Qazvin 40%, national 51%, 11 points behind')
  })
})

describe('months and scopes', () => {
  it('disables only months after the running one', () => {
    const current = { year: 1405, month: 7 }
    expect(isFutureMonth({ year: 1405, month: 8 }, current)).toBe(true)
    expect(isFutureMonth({ year: 1405, month: 7 }, current)).toBe(false)
    expect(isFutureMonth({ year: 1404, month: 12 }, current)).toBe(false)
  })

  it('reads ?month=', () => {
    expect(parseMonthParam('1405-06')).toEqual({ year: 1405, month: 6 })
    expect(parseMonthParam('1405-13')).toBeNull()
    expect(parseMonthParam(null)).toBeNull()
  })

  it('round-trips a scope through one select value', () => {
    expect(scopeValue(null)).toBe('country')
    expect(parseScopeValue('rm:Pirayesh')).toEqual({ lens: 'rm', key: 'Pirayesh' })
    expect(parseScopeValue(scopeValue({ lens: 'contractor', key: 'A:B' })))
      .toEqual({ lens: 'contractor', key: 'A:B' })
  })
})

describe('pending (UEP-38)', () => {
  const measures = { onair: { count: 90 }, dt: { count: 80 }, full: { count: 50 }, ict: { count: 60 }, cra: { count: 55 } }

  it.each([
    ['onair', 10], ['dt', 20], ['ict', 20], ['cra', 25], ['full', 30],
  ])('%s', (key, expected) => {
    expect(pendingOf(measures, 100, key)).toBe(expected)
  })
})

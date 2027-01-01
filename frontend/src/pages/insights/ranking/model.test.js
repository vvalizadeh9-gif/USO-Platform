import { describe, expect, it } from 'vitest'
import { board } from '../../../../e2e/rankingFixtures'
import {
  baseText, beforeText, byPlace, captionOf, cleared, closestOf, gradeCounts, gradeParams, isEmpty, isFiltered, monthOptions,
  moveOf, nextText, ordinal, periodText, rangeOf, readView, sinceText, spokenOf, totalsOf, writeView,
} from './model'

const NOW = { year: 1405, month: 9 }
const read = (search) => readView(new URLSearchParams(search), NOW)
const answer = (search = '') => board(`http://uep/grade?${search}`)
const START = { league: 'contractor', work: 'dt', span: 'all', year: null, month: null }

describe('the address', () => {
  it('opens on contractors, drive test, all to date, this month', () => {
    expect(read('')).toEqual(START)
    expect(writeView(START).toString()).toBe('')
  })

  it('reads back what it wrote', () => {
    const view = { league: 'coordinator', work: 'cra', span: 'month', year: 1405, month: 8 }
    expect(readView(writeView(view), NOW)).toEqual(view)
  })

  it.each([
    ['tech=ict', { work: 'ict' }],
    ['tech=both&by=qty', { work: 'both' }],
    ['month=0', { span: 'year' }],
    ['year=1404&month=0', { span: 'year', year: 1404, month: 12 }],
    ['year=1405&month=7', { year: 1405, month: 7 }],
    ['month=7', { year: 1405, month: 7 }],
  ])('keeps the old link ?%s working', (search, want) => {
    expect(read(search)).toEqual({ ...START, ...want })
  })

  it.each(['work=x', 'span=week', 'league=a', 'year=1405&month=10', 'year=1405&month=9', 'year=1300&month=2', 'month=13', 'year=a&month=b'])(
    'falls back on ?%s', (search) => expect(read(search)).toEqual(START))

  it('clears the lists and keeps the league', () => {
    const view = { league: 'coordinator', work: 'cra', span: 'month', year: 1405, month: 8 }
    expect(isFiltered(view)).toBe(true)
    expect(cleared(view)).toEqual({ ...START, league: 'coordinator' })
    expect(isFiltered(cleared(view))).toBe(false)
  })

  it('leaves the open month to the server', () => {
    expect(gradeParams(START)).toEqual({ work: 'dt', span: 'all' })
    expect(gradeParams({ ...START, year: 1405, month: 8 })).toEqual({ work: 'dt', span: 'all', year: 1405, month: 8 })
  })
})

describe('the months', () => {
  const months = { first: { year: 1404, month: 11 }, open: { year: 1405, month: 1 } }
  it('run from the open one back to the first, over the new year', () => {
    expect(monthOptions(months, months.open).map((m) => m.label)).toEqual(['Farvardin 1405', 'Esfand 1404', 'Bahman 1404'])
  })
  it('hold a chosen month from before the first', () => {
    expect(monthOptions(months, { year: 1404, month: 10 }).at(-1)).toEqual({ value: '1404-10', label: 'Dey 1404' })
  })
})

describe('the words', () => {
  const past = (span) => ({ work: 'dt', span, year: 1405, month: 8, is_open: false, before: { year: 1405, month: 7 } })
  it.each([
    ['all', 'assigned sites', 'of assigned sites', 'all until the end of Aban 1405', 'the end of Mehr 1405'],
    ['month', 'month plan', 'of the month plan', 'only Aban 1405', 'Mehr 1405'],
    ['year', 'year plan', 'of the year plan', '1405 until the end of Aban', 'the end of Mehr 1405'],
  ])('fit %s', (span, base, caption, period, before) => {
    const data = past(span)
    expect([baseText(data), captionOf(data, 'pct'), periodText(data), beforeText(data)]).toEqual([base, caption, period, before])
  })
  it('say "by today" in the open month, and villages for approvals', () => {
    expect(captionOf({ ...past('month'), is_open: true }, 'pct')).toBe('of the plan by today')
    expect(captionOf({ ...past('all'), work: 'ict' }, 'pct')).toBe('of drive-tested villages')
    expect(captionOf({ ...past('all'), work: 'ict' }, 'qty')).toBe('villages approved')
  })
  it('count places', () => expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd']))
  it('name the range of each grade', () => {
    const { grades } = answer().limits
    expect(grades.map((_, i) => rangeOf(grades, i))).toEqual(['90% and more', '80 to 89%', '70 to 79%', 'Below 70%'])
  })
})

describe('the people', () => {
  const data = answer()
  const rows = data.groups.contractor
  const by = (name) => rows.find((r) => r.name === name)
  const names = (list) => list.map((r) => r.name)

  it('stand by grade, who has none last', () => {
    expect(names(byPlace(rows, 'grade'))).toEqual(['Novin Rasa', 'Zagros Netco', 'Pishro Fan', 'Arvand Tel', 'Kavir Towers', 'Damavand Link'])
  })
  it('are counted by grade', () => {
    expect(gradeCounts(rows, data.limits.grades)).toEqual({
      counts: [{ grade: 'A', count: 1 }, { grade: 'B', count: 0 }, { grade: 'C', count: 1 }, { grade: 'D', count: 3 }], none: 1,
    })
  })
  it('add up, and who has no plan is left out of the share', () => {
    expect(totalsOf([{ qty: 5, base: 10 }, { qty: 7, base: null }])).toEqual({ base: 10, qty: 12, share: 50 })
    expect(totalsOf([{ qty: 7, base: null }])).toMatchObject({ share: null })
  })
  it('know who is closest to the next grade, and what it takes', () => {
    expect(closestOf(rows).name).toBe('Pishro Fan')
    expect(closestOf([by('Novin Rasa')])).toBeNull()
    expect([by('Zagros Netco'), by('Novin Rasa'), by('Damavand Link'), { reason: 'no_plan' }].map(nextText))
      .toEqual(['15 more for B', 'Top grade', 'Too few to grade', 'No plan'])
  })
  it('name the day of the change', () => {
    expect([sinceText(data), sinceText({ ...data, span: 'month' }), sinceText({ before: null })]).toEqual(['30 Aban', 'Aban', ''])
  })

  it('say how the place by grade moved', () => {
    expect(moveOf(by('Novin Rasa'), data)).toEqual({ tone: 'up', text: '3 up', why: '4th at the end of Aban 1405, 1st now' })
    expect(moveOf(by('Arvand Tel'), data)).toMatchObject({ tone: 'down', text: '2 down' })
    expect(moveOf(by('Pishro Fan'), data)).toMatchObject({ tone: 'same', text: 'same' })
    expect(moveOf(by('Damavand Link'), data)).toBeNull()
    expect(moveOf({ places: { grade: 2, grade_before: null } }, data)).toMatchObject({ text: 'new' })
    expect(moveOf(by('Novin Rasa'), { ...data, before: null })).toBeNull()
  })
  it('are told in one sentence', () => {
    expect(spokenOf(by('Novin Rasa'), data)).toBe('90 sites tested, 100 assigned sites, 90%, grade A, 1st by grade. 4th at the end of Aban 1405, 1st now.')
    expect(spokenOf(by('Damavand Link'), data)).toBe('6 sites tested, 8 assigned sites, 75%, too few to compare.')
  })
  it('know an empty league', () => {
    expect(isEmpty(answer('year=1405&month=5').groups.contractor)).toBe(true)
    expect(isEmpty(rows)).toBe(false)
  })
})

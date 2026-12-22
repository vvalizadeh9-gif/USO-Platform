import { describe, expect, it } from 'vitest'
import {
  ageBar, cardSections, lateByApp, openUrl, ownTotal, rowCount, rowStatus, statusLabel, statusParts, unitFor,
} from './homeLogic'

const TOTALS = { todo: 20, todo_late: 4, todo_due_soon: 6, todo_on_time: 10, todo_no_date: 0 }
const ticket = (over) => ({ queue_key: 'q', holder: 'self', count: 10, late: 2, due_soon: 3, on_time: 4, no_date: 1, ...over })

describe('the key numbers (UEP-73)', () => {
  it('keeps every status, and No date only above zero', () => {
    expect(statusParts(TOTALS).map((p) => p.key)).toEqual(['late', 'due_soon', 'on_time'])
    expect(statusParts({ ...TOTALS, todo_no_date: 3, todo_late: 0 }).map((p) => p.key)).toEqual(['late', 'due_soon', 'on_time', 'no_date'])
  })

  it('adds up to To do', () => {
    const totals = { todo: 23, todo_late: 4, todo_due_soon: 6, todo_on_time: 10, todo_no_date: 3 }
    expect(statusParts(totals).reduce((n, p) => n + p.count, 0)).toBe(totals.todo)
  })

  it('says Due soon', () => {
    expect(statusLabel('due_soon')).toBe('Due soon')
  })
})

describe('a queue row', () => {
  it('says late, else On time, and No date only when nothing in it has one', () => {
    expect(rowStatus(ticket(), null)).toEqual({ text: '2 late', late: true })
    expect(rowStatus(ticket({ late: 0 }), null)).toEqual({ text: 'On time', late: false })
    expect(rowStatus(ticket({ late: 0, no_date: 10 }), null)).toEqual({ text: 'No date', late: false })
  })

  it('names the part it counts under a status filter', () => {
    expect(rowStatus(ticket(), 'late').text).toBe('2 late')
    expect(rowStatus(ticket(), 'due_soon')).toEqual({ text: 'Due soon', late: false })
    expect(rowStatus(ticket({ holder: 'others' }), 'waiting').text).toBe('2 late')
  })

  it('shows only the filtered part, and 0 for rows someone else holds', () => {
    expect(rowCount(ticket(), null)).toBe(10)
    expect(rowCount(ticket(), 'late')).toBe(2)
    expect(rowCount(ticket({ holder: 'others' }), 'late')).toBe(0)
    expect(rowCount(ticket({ holder: 'others' }), 'waiting')).toBe(10)
    expect(rowCount(ticket(), 'waiting')).toBe(0)
  })

  it('splits a card into the viewer’s rows (reminder last) and Waiting on others', () => {
    const s = cardSections([
      ticket({ queue_key: 'mojri', holder: 'reminder', count: 1 }),
      ticket({ queue_key: 'ict', holder: 'others' }),
      ticket({ queue_key: 'dt' }),
      ticket({ queue_key: 'empty', count: 0 }),
    ])
    expect(s.mine.map((t) => t.queue_key)).toEqual(['dt', 'mojri'])
    expect(s.theirs.map((t) => t.queue_key)).toEqual(['ict'])
  })

  it('leaves out rows with nothing in the filtered part', () => {
    const rows = [
      ticket({ queue_key: 'dt', late: 0 }), ticket({ queue_key: 'hc' }), ticket({ queue_key: 'ict', holder: 'others' }),
      ticket({ queue_key: 'mojri', holder: 'reminder', count: 1, mojri: { age_days: 9, stale: true } }),
    ]
    expect(cardSections(rows, 'late').mine.map((t) => t.queue_key)).toEqual(['hc', 'mojri'])
    expect(cardSections(rows, 'late').theirs).toEqual([])
    expect(cardSections(rows, 'waiting')).toMatchObject({ mine: [], theirs: [{ queue_key: 'ict' }] })
  })

  it('agrees its unit with its number', () => {
    expect(unitFor(1, 'sites')).toBe('site')
    expect(unitFor(2, 'villages')).toBe('villages')
    expect(unitFor(1, 'fixes')).toBe('fix')
  })
})

describe('what a card and the Apps list add up', () => {
  const groups = [
    { key: 'drive_test', tickets: [ticket(), ticket({ late: 5 }), ticket({ holder: 'others', late: 9 })] },
    { key: 'acceptance', tickets: [ticket({ holder: 'others', late: 7 })] },
  ]
  it('counts only the viewer’s own items', () => {
    expect(ownTotal(groups[0].tickets)).toBe(20)
    expect(lateByApp(groups)).toEqual({ 'drive-test': 7, acceptance: 0 })
    expect(lateByApp(undefined)).toEqual({})
  })
})

describe('the list panel (UEP-27)', () => {
  it('puts the SLA tick at the middle of a track twice the SLA long', () => {
    expect(ageBar({ status: 'on_time', age_days: 7, sla_days: 14 })).toEqual({ width: 25, tick: 50 })
    expect(ageBar({ status: 'late', age_days: 60, sla_days: 14 })).toEqual({ width: 100, tick: 50 })
    expect(ageBar({ status: 'no_date', age_days: null, sla_days: null })).toEqual({ width: 100, tick: null })
  })

  it('carries the filter and search to the queue page', () => {
    expect(openUrl('/drive-test?tab=assign', { status: 'late', q: ' TEH ' })).toBe('/drive-test?tab=assign&status=late&q=TEH')
    expect(openUrl('/filing', { status: 'all', q: '' })).toBe('/filing')
  })
})

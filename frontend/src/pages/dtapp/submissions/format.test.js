// The words of Submissions, and what makes a letter complete.
import { shamsiDay } from '../../../lib/shamsi'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cycleOf, dueWords, mojriParts, pasteText, shareMessage, villageStatus } from './format'
import { canSend, isChanged, letterFileProblem, newLetter } from './letter'

const TODAY = '2026-12-22T09:00:00Z' // 1405/10/01

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date(TODAY) }))
afterEach(() => vi.useRealTimers())

describe('days', () => {
  it('writes a day and a moment in Shamsi, with Latin digits', () => {
    expect(shamsiDay('2026-12-22')).toBe('1405/10/01')
    expect(shamsiDay('2026-12-21T21:00:00Z')).toBe('1405/10/01') // past midnight in Tehran
    expect(shamsiDay(null)).toBe('')
  })

  it('says how far the next batch is', () => {
    expect([5, 1, 0, -3, null].map(dueWords)).toEqual(['due in 5 days', 'due in 1 day', 'due today', '3 days late', ''])
    expect(cycleOf({ day: 7, days: 14, due_in: 7, last_number: 40, last_date: '2026-12-15' }))
      .toEqual({ pct: 50, due: 'due in 7 days', line: 'Day 7 of 14, #40 sent 1405/09/24' })
    expect(cycleOf({ day: 20, days: 14, due_in: -6, last_number: 40, last_date: '2026-12-02' }).pct).toBe(100)
    expect(cycleOf(null).line).toBe('No batch sent yet')
  })
})

describe('what Mojri says', () => {
  it('has three parts, also for a batch with no split', () => {
    expect(mojriParts({ in_mojri: 4, waiting: 2, follow_up: 1 }).map((p) => [p.tone, p.count])).toEqual([['good', 4], ['start', 2], ['bad', 1]])
    expect(mojriParts(null).every((p) => p.count === 0)).toBe(true)
  })

  it('words a village for a coordinator who only reads', () => {
    expect(villageStatus({ status: 'in_draft', batch_number: 40 }).label).toBe('In draft #40')
    expect(villageStatus({ status: 'waiting', batch_number: 39 })).toMatchObject({ label: 'Waiting for Mojri', note: '#39' })
    expect(villageStatus({ status: 'waiting', outside_uep: true }).note).toBe('sent outside UEP')
    expect(villageStatus({ status: 'follow_up', days: 41 })).toMatchObject({ tone: 'bad', note: '41 days' })
  })
})

describe('what is shared', () => {
  it('writes the link and one line per village', () => {
    const text = shareMessage({
      villages: 2, sites: 1, url: 'https://uep/p/1', until: '1405/10/08',
      rows: [{ site_code: 'KR1', village_code: '252', village_name: 'گلزار', province: 'کرمان' }, { site_code: 'KR1', village_code: '253', village_name: '', province: 'کرمان' }],
    })
    expect(text.split('\n')).toEqual(['SSV files of 2 villages on 1 site', 'Link, until 1405/10/08: https://uep/p/1', '', 'KR1  252  گلزار  کرمان', 'KR1  253  کرمان'])
  })

  it('keeps every cell in its own column when pasted', () => {
    expect(pasteText([['a', 'b'], [1, null], ['x\ty', 'two\nlines']])).toBe('a\tb\n1\t\nx y\ttwo lines')
  })
})

describe('a letter', () => {
  const file = (name, size = 10) => ({ name, size })

  it('can be sent with a number and a day that is not in the future', () => {
    expect(canSend({ no: ' 4810 ', date: '1405/10/01' })).toBe(true)
    expect(canSend({ no: '  ', date: '1405/10/01' })).toBe(false)
    expect(canSend({ no: '4810', date: '1405/10/02' })).toBe(false)
    expect(canSend({ no: '4810', date: '1405/12/30' })).toBe(false)
    expect(canSend({ no: '4810', date: '' })).toBe(false)
  })

  it('takes a PDF or a picture of a sane size', () => {
    expect(letterFileProblem(file('MTN-4810.PDF'))).toBe('')
    expect(letterFileProblem(file('letter.docx'))).toBe('Choose a PDF or a picture')
    expect(letterFileProblem(file('scan.pdf', 10 ** 9))).toMatch(/^The file is over \d+ MB$/)
  })

  it('knows whether its number or day was changed', () => {
    const saved = { no: '9110', date: '2026-12-15' }
    const letter = newLetter(saved)
    expect(letter).toEqual({ no: '9110', date: '1405/09/24', file: null, error: '' })
    expect(isChanged(letter, saved)).toBe(false)
    expect(isChanged({ ...letter, date: '1405/09/25' }, saved)).toBe(true)
    expect(isChanged(newLetter({}), {})).toBe(false)
  })
})

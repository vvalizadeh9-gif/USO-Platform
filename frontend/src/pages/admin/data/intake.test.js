import { describe, expect, it } from 'vitest'
import { historyRows, takeBackText, workKinds } from './historyRows'
import { clockText, secondsLeft, sizeText, stepAt, stepText } from './intake'

const file = { name: 'CPM.xlsx', size: 8 * 1048576 }
const at = (phase, more = {}) => ({ phase, file, sent: 0, left: null, waited: 0, kind: 'cpm', ...more })

describe('a file on its way in', () => {
  it('says a size and a wait the way people do', () => {
    expect([sizeText(8 * 1048576), sizeText(2100), sizeText(10)]).toEqual(['8.0 MB', '2 KB', '1 KB'])
    expect([clockText(0), clockText(75)]).toEqual(['0:00', '1:15'])
  })

  it('guesses the time left only once there is a pace', () => {
    expect(secondsLeft(0, 2000)).toBeNull()
    expect(secondsLeft(0.1, 100)).toBeNull()
    expect(secondsLeft(0.25, 1000)).toBe(3)
  })

  it('stands on one step in every phase', () => {
    expect(['idle', 'send', 'read', 'compare', 'review', 'save', 'done'].map(stepAt)).toEqual([-1, 0, 1, 2, 3, 3, 4])
  })

  it('has each step say what it found, how it goes, or what is to come', () => {
    expect(stepText(0, at('send', { sent: 0.456, left: 3 }))).toBe('45% · 3 s left')
    expect(stepText(0, at('compare'))).toBe('8.0 MB arrived')
    expect(stepText(1, at('compare'))).toBe('CPM file')
    expect(stepText(2, at('compare', { waited: 4 }))).toBe('Comparing, 0:04')
    expect(stepText(3, at('compare'))).toBe('You decide')
    expect(stepText(3, at('review'))).toBe('Waiting for you')
    expect(stepText(3, at('done'))).toBe('In UEP')
  })
})

describe('History', () => {
  const counts = { records: 2, sites: 1, villages: 0, ict: { new: 2 }, dt: { new: 0 } }

  it('files a template under every kind it holds', () => {
    expect(workKinds(counts)).toEqual(['ict'])
    expect(workKinds({ dt: { same: 1 }, cra: { new: 1 } })).toEqual(['dt', 'cra'])
    expect(workKinds(undefined)).toEqual(['dt'])
  })

  it('lists every file that came in, newest first', () => {
    const rows = historyRows({
      cpm: [{ id: 1, filename: 'cpm.xlsx', created_at: '2026-12-01T08:00:00Z', new_count: 2, new_villages_count: 3, changed_count: 0 }],
      work: [
        { id: 2, filename: 'ict.xlsx', applied_at: '2026-12-03T08:00:00Z', status: 'undone', counts },
        { id: 3, filename: 'looked.xlsx', applied_at: null, status: 'previewed', counts },
      ],
      budget: [{ name: 'Price book', files: [{ id: 4, filename: 'p.xlsx', at: '2026-12-02T08:00:00Z', summary: '12 prices' }] }],
    })
    expect(rows.map((r) => r.filename)).toEqual(['ict.xlsx', 'p.xlsx', 'cpm.xlsx'])
    expect(rows.map((r) => r.note ?? null)).toEqual(['Taken back out', 'Price book: 12 prices', null])
  })

  it('says what taking a file out takes back', () => {
    expect(takeBackText(counts)).toBe('This takes back 2 records of 1 site. What changed after this file stays.')
  })
})

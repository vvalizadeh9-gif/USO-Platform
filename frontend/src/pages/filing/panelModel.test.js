// UEP-32: the filling panel's rules and Fill by letter's code parsing.
import { describe, expect, it } from 'vitest'
import {
  afterSave,
  barSegments,
  bucketGroups,
  footerText,
  itemsBody,
  panelProblems,
  partialSplit,
  RETURNED,
  filterRows,
  problemSummary,
  letterSummary,
  openTechs,
  parseCodes,
  resolveCode,
  togglePick,
  villageOutcome,
} from './panelModel'

const row = (id, extra = {}) => ({
  village_id: id, village_code: `V-${id}`, site_code: 'ESF-118', read_only: false, in_validation: false,
  techs: [{ tech: '2G', state: 'waiting' }, { tech: '3G', state: 'waiting' }], ...extra,
})

describe('the bucket filter (UEP-40)', () => {
  it('filters by status bucket, or by returned for the Returned row', () => {
    const rows = [row(1, { status_bucket: 'waiting' }), row(2, { status_bucket: 'waiting', returned: { reason: 'x' } })]
    expect(filterRows(rows, null)).toHaveLength(2)
    expect(filterRows(rows, RETURNED).map((r) => r.village_id)).toEqual([2])
    expect(filterRows(rows, 'waiting')).toHaveLength(2)
  })
})

describe('the village rule', () => {
  const open = ['2G', '3G', '4G']
  it('rejects the village when any one technology is rejected', () => {
    expect(villageOutcome({ '2G': 'approved', '3G': 'approved', '4G': 'rejected' }, open)).toBe('rejected')
    expect(villageOutcome({ '4G': 'rejected' }, open)).toBe('rejected')
  })
  it('approves only when every open technology is approved', () => {
    expect(villageOutcome({ '2G': 'approved', '3G': 'approved', '4G': 'approved' }, open)).toBe('approved')
    expect(villageOutcome({ '2G': 'approved' }, open)).toBe('partial')
    expect(villageOutcome({}, open)).toBe('none')
  })
  it('offers only requested technologies not yet approved', () => {
    expect(openTechs({ techs: [{ tech: '2G', state: 'approved' }, { tech: '4G', state: 'rejected' }] })).toEqual(['4G'])
  })
  it('clears a pick on a second click of the same side', () => {
    expect(togglePick({ '2G': 'approved' }, '2G', 'approved')).toEqual({})
    expect(togglePick({ '2G': 'approved' }, '2G', 'rejected')).toEqual({ '2G': 'rejected' })
  })
})

describe('the panel footer and save', () => {
  const letter = { no: '9870', date: '20 Nov 2026', scans: [{ id: 's', status: 'ready' }], attachments: [] }
  const today = '2026-12-01'
  it('words the outcome', () => {
    expect(footerText('rejected', {}, [], 'NWG RND').text).toBe('Village rejected · to NWG RND')
    expect(footerText('approved', {}, [], null).text).toBe('Village approved')
    expect(footerText('partial', { '2G': 'approved', '3G': 'approved' }, ['2G', '3G', '4G'], null).text).toBe('2G, 3G approved · 4G waiting')
    expect(partialSplit({ '2G': 'approved' }, ['2G', '3G', '4G'])).toEqual({ set: ['2G'], left: ['3G', '4G'] })
    expect(footerText('none', {}, [], null).text).toBe('No status change')
  })
  it('names every problem per field; files are optional and a partial pick is allowed', () => {
    expect(panelProblems({ outcome: 'rejected', category: null, comment: 'x', letter, today })).toEqual({ category: 'Pick a category.' })
    expect(panelProblems({ outcome: 'partial', category: null, comment: 'x', letter, today })).toEqual({})
    expect(panelProblems({ outcome: 'approved', category: null, comment: 'x', letter: { ...letter, scans: [] }, today })).toEqual({})
    const empty = panelProblems({ outcome: 'approved', category: null, comment: ' ', letter: { no: '', date: '', scans: [], attachments: [] }, today })
    expect(Object.keys(empty)).toEqual(['no', 'date', 'comment'])
    expect(problemSummary(empty)).toBe('Fix 3 things to save')
    expect(panelProblems({ outcome: 'approved', comment: 'x', letter: { ...letter, date: '2 Dec 2026' }, today }).date).toMatch(/future/)
    expect(panelProblems({ outcome: 'approved', comment: 'x', letter: { ...letter, scans: [{ status: 'uploading' }] }, today }).files).toMatch(/uploading/)
    expect(panelProblems({ outcome: 'none', category: null, comment: 'x', letter: { no: '' }, today })).toEqual({})
  })
  it('sends a category only for a rejected village, every ready file and an ISO date', () => {
    const body = itemsBody({
      authority: 'ICT', comment: ' ok ', requestId: 'r',
      letter: { ...letter, attachments: [{ id: 'x', status: 'ready' }, { id: 'bad', status: 'error' }] },
      items: [
        { villageId: 1, picks: { '2G': 'approved' }, category: 'cpg_power' },
        { villageId: 2, picks: { '2G': 'rejected' }, category: 'cpg_power' },
      ],
    })
    expect(body.scan_ids).toEqual(['s', 'x'])
    expect(body.letter_date).toBe('2026-11-20')
    expect(body.comment).toBe('ok')
    expect(body.items.map((i) => i.category)).toEqual([null, 'cpg_power'])
  })
  it('opens the next village after a save, or the previous one at the end', () => {
    const rows = [row(1), row(2), row(3)]
    expect(afterSave(rows, 2)).toBe(3)
    expect(afterSave(rows, 3)).toBe(2)
  })
})

describe('the status card', () => {
  it('splits a contractor into Your action and With others, and hides zero chips from the bar', () => {
    const groups = bucketGroups(true, 'ICT', { not_filled: 3, rejected: 0, waiting: 2, rejected_teams: 1, in_validation: 0 })
    expect(groups.map((g) => g.caption)).toEqual(['Your action', 'With others'])
    expect(groups[0].chips.map((c) => c.label)).toEqual(['Not filled', 'Rejected · yours'])
    expect(barSegments(groups).map((s) => s.key)).toEqual(['not_filled', 'waiting', 'rejected_teams'])
  })
  it('gives staff one group of four buckets', () => {
    const [group] = bucketGroups(false, 'CRA', {})
    expect(group.chips.map((c) => c.label)).toEqual(['Not filled', 'Rejected', 'Waiting for CRA', 'In validation'])
  })
})

describe('Fill by letter codes', () => {
  const rows = [row(1), row(2), row(3, { site_code: 'YZD-4', in_validation: true }), row(4, { site_code: 'YZD-4' })]
  it('splits on space, comma and new line', () => {
    expect(parseCodes('V-1, V-2\nESF-118  x')).toEqual(['V-1', 'V-2', 'ESF-118', 'x'])
  })
  it('adds a site\'s pending villages, one village, and marks unknown codes', () => {
    expect(resolveCode('esf-118', rows)).toMatchObject({ kind: 'site', villageIds: [1, 2] })
    expect(resolveCode('V-2', rows)).toMatchObject({ kind: 'village', villageIds: [2] })
    expect(resolveCode('V-XXX-1', rows)).toMatchObject({ kind: 'missing', villageIds: [] })
  })
  it('never adds a village already in validation', () => {
    expect(resolveCode('YZD-4', rows).villageIds).toEqual([4])
    expect(resolveCode('V-3', rows).villageIds).toEqual([])
  })
  it('counts rejected villages and those still needing a category', () => {
    const picks = { 1: { '2G': 'approved' }, 2: { '2G': 'rejected' }, 4: { '2G': 'rejected' } }
    expect(letterSummary([1, 2, 4], picks, { 2: 'parked' })).toEqual({ approved: 1, rejected: 2, needCategory: 1 })
  })
})

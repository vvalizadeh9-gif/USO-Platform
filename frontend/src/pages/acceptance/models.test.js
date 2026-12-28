// The Acceptance app's rules without a page (UEP-82): who may do what, what
// stops a save, pasted lines, and the requests a decision becomes.
import { describe, expect, it } from 'vitest'
import { AcceptanceServer, OWNERS, REASONS } from '../../../e2e/acceptanceFixtures.js'
import { rowOfVillage } from '../../components/letter-files/sheetRow'
import {
  CONFIRM, RETURN, changeProblems, checkParts, checkRows, decidedWords, decisionRequest, dueWords, groupRows, returnProblems,
  tickGroup, tickOne, withoutReason,
} from './checkModel'
import {
  blankForm, footLine, formProblems, isChanged, isCommentOnly, letterBody, partOfResult, problemLine, saveLabel, serverProblems,
} from './formModel'
import { blankCorrection, correctionBody, correctionLine, correctionProblems, isTouched } from './correctModel'
import { appendPage, monthOptions } from './historyModel'
import { markOf, openEnds } from './journeyModel'
import { fileTabs, filesOf } from './letterFileModel'
import { blankMany, manyProblems, onlyComment, pastedLines, suggestionsFor, withFound, withoutRow } from './letterModel'
import { ownerOn, reasonBook } from './reasonModel'
import {
  CONTRACTOR, MTN, READER, TEAM, actsOf, canFill, outcomeOf, recoveryStep, rowAfter, rowsInPart, statusOf, togglePick, viewerOf,
} from './villageModel'

const TODAY = new Date(2026, 11, 22)
const bookOf = (canChoose, authority = 'ICT') => reasonBook({ reasons: REASONS[authority], owners: OWNERS, can_choose_owner: canChoose })
const book = bookOf(true)
const TECHS = [{ tech: '2G', state: 'approved' }, { tech: '3G', state: 'waiting' }, { tech: '4G', state: 'rejected' }]
const rejected = {
  village_id: 1, village_code: '2316000', village_name: 'Dehno', site_code: 'S1100', contractor: 'Huawei', state: 'rejected', status_bucket: 'rejected',
  category: 'Down Site', category_code: 'ict_down_site', owner_role: 'CpgRolloutPM', basket_owner: 'CPG Project', techs: TECHS,
}
const LETTER = { no: '9871', date: '1405/09/10', comment: 'Result' }

describe('what each person can do with a village', () => {
  it('reads the viewer from what the server allows', () => {
    expect(viewerOf({ lands_directly: true })).toBe(MTN)
    expect(viewerOf({ owner_fix: true })).toBe(TEAM)
    expect(viewerOf({})).toBe(CONTRACTOR)
    expect(viewerOf({ read_only: true })).toBe(READER)
    expect(viewerOf(undefined)).toBe(READER)
  })

  it.each([
    ['MTN on a rejected village', {}, MTN, ['owner', 'recover', 'letter']],
    ['its contractor', {}, CONTRACTOR, ['recover', 'letter']],
    ['the team that owns it', {}, TEAM, ['recover']],
    ['a contractor on a village of a team', { with_others: true }, CONTRACTOR, ['comment']],
    ['anyone while MTN checks it', { in_validation: true }, MTN, ['comment']],
    ['MTN on a waiting village', { state: 'waiting' }, MTN, ['letter']],
    ['a reader', {}, READER, []],
  ])('%s', (_name, change, viewer, acts) => {
    expect(actsOf({ ...rejected, ...change }, viewer)).toEqual(acts)
  })

  it('names a status for whoever reads it', () => {
    expect(statusOf({ ...rejected, status_bucket: 'in_validation', in_validation: true }, 'ICT', CONTRACTOR).name).toBe('With MTN')
    expect(statusOf({ ...rejected, status_bucket: 'waiting', state: 'waiting' }, 'CRA', MTN).name).toBe('Waiting for CRA')
    expect(statusOf(rejected, 'ICT', MTN)).toMatchObject({ name: 'Rejected', note: 'Down Site' })
    expect(statusOf({ ...rejected, recovery: { status: 'returned' } }, 'ICT', TEAM).note).toBe('Sent back')
  })

  it('knows where on the way back a village stands', () => {
    expect(recoveryStep(rejected)).toBe(1)
    expect(recoveryStep({ ...rejected, in_validation: true, recovery: { status: 'waiting' } })).toBe(2)
    expect(recoveryStep({ ...rejected, state: 'waiting', recovered: true })).toBe(3)
    expect(recoveryStep({ ...rejected, state: 'waiting' })).toBe(-1)
  })

  it('filters and moves through the list', () => {
    const rows = [rejected, { ...rejected, village_id: 2, returned: {}, status_bucket: 'waiting' }]
    expect(rowsInPart(rows, 'waiting', MTN)).toEqual([rows[1]])
    expect(rowsInPart(rows, 'returned', MTN)).toEqual([rows[1]])
    expect(rowAfter(rows, rows[0])).toBe(rows[1])
    expect(rowAfter(rows, rows[1])).toBe(rows[0])
    expect(rowAfter([rejected], rejected)).toBeNull()
  })
})

describe('the result of a letter', () => {
  it('rejects the village on one rejected technology', () => {
    expect(outcomeOf({}, ['3G', '4G'])).toBe('none')
    expect(outcomeOf({ '3G': 'approved' }, ['3G', '4G'])).toBe('partial')
    expect(outcomeOf({ '3G': 'approved', '4G': 'approved' }, ['3G', '4G'])).toBe('approved')
    expect(outcomeOf({ '4G': 'rejected' }, ['3G', '4G'])).toBe('rejected')
  })
  it('clears a result that is pressed again', () => {
    expect(togglePick({ '3G': 'approved' }, '3G', 'approved')).toEqual({})
    expect(togglePick({ '3G': 'approved' }, '3G', 'rejected')).toEqual({ '3G': 'rejected' })
  })
})

describe('reasons and owners', () => {
  it('brings the owner with the reason; only MTN may choose another', () => {
    expect(book.ownerFor('ict_down_site')).toBe('CpgRolloutPM')
    expect(book.mayChooseOwner('ict_down_site')).toBe(true)
    expect(bookOf(false).mayChooseOwner('ict_down_site')).toBe(false)
    expect(bookOf(false).mayChooseOwner('ict_other')).toBe(true)
  })
  it('asks for words with “Other” and with an owner that is not the reason’s', () => {
    expect(book.needsWords('ict_other', 'NwgPlanning')).toBe(true)
    expect(book.needsWords('ict_down_site', 'NwgPlanning')).toBe(true)
    expect(book.needsWords('ict_down_site', 'CpgRolloutPM')).toBe(false)
  })
  it('names the contractor of the village as the owner', () => {
    expect(ownerOn(book, 'Contractor', rejected)).toBe('Huawei')
    expect(ownerOn(book, 'NwgPlanning', rejected)).toBe('NWG RND')
  })
  it('is empty until the server answered', () => expect(reasonBook(null).reasons).toEqual([]))
})

describe('the form of one village', () => {
  const problems = (form, row = rejected) => formProblems(form, row, TODAY)

  it('asks for the letter, the reason and the comment of a rejection', () => {
    const form = { ...blankForm(rejected, 'letter'), picks: { '4G': 'rejected' } }
    const found = problems(form)
    expect(Object.keys(found)).toEqual(['category', 'no', 'date', 'comment'])
    expect(problemLine(found, 'submit')).toBe('Fix 4 things to submit')
    expect(problems({ ...form, ...LETTER, category: 'ict_coverage' })).toEqual({ owner: 'Pick an owner.' })
    expect(problems({ ...form, ...LETTER, category: 'ict_coverage', owner: 'NwgPlanning' })).toEqual({})
  })
  it('needs words for “Other” and for a recovery', () => {
    const other = { ...blankForm(rejected, 'owner'), category: 'ict_other', owner: 'NwgPlanning' }
    expect(problems(other)).toEqual({ comment: 'Add a comment.' })
    expect(problems(blankForm(rejected, 'recover'))).toEqual({ comment: 'Write what was fixed.' })
  })
  it('waits for the files', () => {
    const form = { ...blankForm(rejected, 'recover'), comment: 'Fixed', scans: [{ key: 1, status: 'uploading' }] }
    expect(problems(form)).toEqual({ files: 'Wait for the files to finish uploading.' })
  })
  it('is only a comment without a result or a new reason', () => {
    expect(isCommentOnly(blankForm(rejected, 'letter'), rejected)).toBe(true)
    expect(isCommentOnly(blankForm(rejected, 'owner'), rejected)).toBe(true)
    expect(saveLabel(blankForm(rejected, 'owner'), rejected)).toBe('Save comment')
    expect(saveLabel(blankForm(rejected, 'recover'), rejected)).toBe('Recovered')
  })
  it('says what the save will do', () => {
    const line = (form, direct = true) => footLine(form, rejected, book, { landsDirectly: direct }).text
    expect(line(blankForm(rejected, 'recover'))).toBe('Goes back to Huawei')
    expect(line(blankForm(rejected, 'recover'), false)).toBe('Goes to MTN for approval')
    expect(line({ ...blankForm(rejected, 'owner'), category: 'ict_coverage', owner: 'NwgPlanning' })).toBe('Goes to NWG RND')
    expect(line({ ...blankForm(rejected, 'letter'), picks: { '3G': 'approved' } })).toBe('4G still waiting, 3G set')
  })
  it('knows the part a letter leaves', () => {
    expect(partOfResult({ act: 'letter', picks: { '3G': 'approved' } }, rejected)).toEqual({ set: ['3G'], left: ['4G'] })
    expect(partOfResult({ act: 'letter', picks: { '4G': 'rejected' } }, rejected)).toBeNull()
  })
  it('starts a returned village with what was filed', () => {
    const row = { ...rejected, returned: { techs: { '4G': 'rejected' }, category: 'ict_route', owner_role: 'Contractor', letter_no: '55', letter_date: '2026-12-01', comment: 'Old' } }
    const form = blankForm(row, 'letter')
    expect(form).toMatchObject({ picks: { '4G': 'rejected' }, category: 'ict_route', no: '55', date: '1405/09/10', comment: 'Old' })
    expect(isChanged(form, blankForm(row, 'letter'))).toBe(false)
    expect(isChanged({ ...form, picks: {} }, form)).toBe(true)
  })
  it('puts the server’s refusals on their fields', () => {
    const err = { response: { data: { detail: { errors: [{ field: 'letter_no', message: 'Used before.' }, { field: 'x', message: 'y' }] } } } }
    expect(serverProblems(err)).toEqual({ no: 'Used before.' })
    expect(serverProblems(new Error('offline'))).toEqual({})
  })
  it('sends a reason only for a rejected village', () => {
    const why = { category: 'ict_coverage', owner: 'NwgPlanning', comment: ' far ' }
    const letter = { ...blankMany(), ...LETTER }
    const body = letterBody({ authority: 'ICT', letter, requestId: 'r', items: [{ row: rejected, picks: { '4G': 'rejected' }, why }, { row: { village_id: 2 }, picks: { '4G': 'approved' }, why }] })
    expect(body).toMatchObject({ letter_no: '9871', letter_date: '2026-12-01', items: [{ village_id: 1, category: 'ict_coverage', owner: 'NwgPlanning', comment: 'far' }, { village_id: 2, category: null }] })
  })
})

describe('Fill by letter', () => {
  it('reads pasted lines, Excel columns and several pairs on a line', () => {
    expect(pastedLines('Site\tVillage\r\nS1100\t2316000\nS1101-2316001 S1102-2316002, S1103-2316003\n\n')).toEqual([
      'S1100\t2316000', 'S1101-2316001', 'S1102-2316002', 'S1103-2316003',
    ])
    expect(pastedLines('S1100-۲۳۱۶۰۰۰')).toEqual(['S1100-۲۳۱۶۰۰۰'])
  })
  it('takes each village and each refused line once, approved at first', () => {
    const found = { villages: [rejected], refused: [{ line: 'S9-1', reason: 'not found' }] }
    const letter = withFound(withFound(blankMany(), found), found)
    expect(letter.rows).toHaveLength(1)
    expect(letter.refused).toHaveLength(1)
    expect(letter.picks[1]).toEqual({ '3G': 'approved', '4G': 'approved' })
    expect(withoutRow(letter, 1)).toMatchObject({ rows: [], picks: {} })
  })
  it('wants a reason and a comment for each rejected village, none for an approved one', () => {
    const letter = { ...withFound({ ...blankMany(), ...LETTER }, { villages: [rejected], refused: [] }), picks: { 1: { '4G': 'rejected' } } }
    expect(manyProblems(letter, TODAY)).toEqual({ whys: '1 rejected village needs a reason and a comment.' })
    const why = { category: 'ict_other', owner: 'NwgPlanning', comment: '' }
    expect(manyProblems({ ...letter, whys: { 1: why } }, TODAY)).toHaveProperty('whys')
    expect(manyProblems({ ...letter, whys: { 1: { ...why, comment: 'Mast' } } }, TODAY)).toEqual({})
    expect(Object.keys(manyProblems(blankMany(), TODAY))).toEqual(['no', 'date', 'rows'])
  })
  it('keeps the comment of a village that becomes approved, not its reason', () => {
    const whys = { 1: { category: 'ict_other', owner: 'NwgPlanning', comment: 'Mast' }, 2: { category: 'ict_other', owner: 'NwgPlanning', comment: ' ' } }
    expect(onlyComment(whys, 1)[1]).toEqual({ category: '', owner: '', comment: 'Mast' })
    expect(onlyComment(whys, 2)).toEqual({ 1: whys[1] })
  })
  it('suggests sites with all their villages, and none that cannot be filled', () => {
    const rows = [rejected, { ...rejected, village_id: 2, village_code: '2316001' }, { ...rejected, village_id: 3, village_code: '2316002', in_validation: true }]
    expect(suggestionsFor('s1100', rows, blankMany()).map((s) => s.hint)).toEqual(['all 2 villages', 'Dehno', 'Dehno'])
    expect(canFill({ ...rejected, with_others: true })).toBe(false)
  })
})

describe('validation', () => {
  const server = new AcceptanceServer()
  const data = server.checks('ICT', {})
  const rows = checkRows(data, {}, new Set())
  const groups = groupRows(rows, data.letters)

  it('puts the recovered villages above the letters and counts both', () => {
    expect(groups[0].id).toBe('recovered')
    expect(groups.reduce((sum, group) => sum + group.rows.length, 0)).toBe(rows.length)
    expect(checkParts(rows).find((p) => p.key === 'recovered').count).toBe(data.recoveries.length)
    expect(checkRows(data, {}, new Set([rows[0].key]))).toHaveLength(rows.length - 1)
    expect(checkRows(null, {}, new Set())).toEqual([])
  })
  it('keeps ticks on one kind', () => {
    const recovered = groups[0].rows[0]
    const filed = groups[1].rows[0]
    expect([...tickOne(new Set([recovered.key]), filed, rows)]).toEqual([filed.key])
    expect(tickOne(new Set([filed.key]), filed, rows).size).toBe(0)
    const all = tickGroup(new Set(), groups[1], rows)
    expect(all.size).toBe(groups[1].rows.length)
    expect(tickGroup(all, groups[1], rows).size).toBe(0)
  })
  it('turns a decision into its request, with a changed reason on confirm only', () => {
    const recovery = groups[0].rows[0]
    expect(decisionRequest({ authority: 'ICT', decision: RETURN, rows: [recovery], reason: 'Why', requestId: 'r' })).toEqual({
      path: '/acceptance/recoveries/review', body: { case_ids: [recovery.case_id], decision: 'return', reason: 'Why', request_id: 'r' },
    })
    const id = groups[1].rows[0].submission_id
    const [changed] = checkRows(data, { [`f${id}`]: { category: 'ict_route', owner: 'Contractor' } }, new Set()).filter((r) => r.submission_id === id)
    const request = (decision) => decisionRequest({ authority: 'ICT', decision, rows: [changed], reason: 'Why' }).body
    expect(request(CONFIRM).items[0]).toMatchObject({ submission_id: id, category: 'ict_route', owner: 'Contractor' })
    expect(request(RETURN)).toMatchObject({ shared_reason: 'Why', items: [{ submission_id: id, version: 1 }] })
    expect(request(RETURN).items[0]).not.toHaveProperty('category')
  })
  it('asks for a reason, and for words with “Other”', () => {
    const reasons = [{ label: 'Other', needs_note: true }, { label: 'Late', needs_note: false }]
    expect(returnProblems({ reason: '', note: '' }, reasons)).toHaveProperty('reason')
    expect(returnProblems({ reason: 'Other', note: ' ' }, reasons)).toHaveProperty('note')
    expect(returnProblems({ reason: 'Late', note: '' }, reasons)).toEqual({})
    expect(changeProblems({ category: 'ict_route', owner: 'NwgPlanning', note: '' }, book)).toHaveProperty('note')
    expect(withoutReason([{ has_rejection: true, category: null }])).not.toBeNull()
  })
  it('speaks in days and villages', () => {
    expect(dueWords(-1)).toEqual({ text: '1 day late', late: true })
    expect(dueWords(0).text).toBe('Due today')
    expect(dueWords(3).text).toBe('3 days left')
    expect(decidedWords([{ isRecovery: false }, {}], CONFIRM)).toBe('2 villages confirmed')
  })
})

describe('history and letter files', () => {
  it('lists the months, newest first, over the new year', () => {
    expect(monthOptions(new Date(2026, 0, 31), 2)).toEqual([{ value: '2026-01', label: 'Jan 2026' }, { value: '2025-12', label: 'Dec 2025' }])
  })
  it('adds a page without repeating a filing', () => {
    expect(appendPage([{ submission_id: 1 }], [{ submission_id: 1 }, { submission_id: 2 }])).toHaveLength(2)
  })
  it('shows the scan first, numbers files of a kind, and finds the village in the sheet', () => {
    const files = filesOf({ evidence: [{ id: 1, kind: 'attachment', viewer: 'file', filename: 'a.xlsx' }, { id: 2, kind: 'scan', viewer: 'pdf', filename: 'a.pdf' }, { id: 3, kind: 'scan', viewer: 'image', filename: 'b.png' }] })
    expect(fileTabs(files).map((t) => t.label)).toEqual(['Scan 1', 'Scan 2', 'Excel'])
    expect(rowOfVillage({ rows: [['Village'], ['2316000 ']] }, '2316000')).toBe(1)
    expect(rowOfVillage(null, '1')).toBe(-1)
  })
})

describe('correcting a confirmed result', () => {
  const filing = {
    techs: [{ tech: '3G', result: 'approved' }, { tech: '4G', result: 'approved' }], category: null, owner_role: null,
    letter_no: '9871', letter_date: '2026-12-01', comment: null,
  }
  const was = blankCorrection(filing)
  const toRejected = { ...was, picks: { '3G': 'approved', '4G': 'rejected' } }

  it('starts with the filing as it stands, and has nothing to save', () => {
    expect(was).toMatchObject({ picks: { '3G': 'approved', '4G': 'approved' }, no: '9871', date: '1405/09/10', comment: '' })
    expect(isTouched(was, was)).toBe(false)
    expect(correctionProblems({ ...was, reason: 'Typing mistake' }, was, TODAY)).toEqual({ nothing: 'Nothing is changed yet' })
  })
  it('always wants to know why, and a full reason for a rejection', () => {
    expect(correctionProblems({ ...was, no: '9872' }, was, TODAY)).toEqual({ reason: 'Write why it is corrected.' })
    expect(Object.keys(correctionProblems(toRejected, was, TODAY))).toEqual(['category', 'comment', 'reason'])
  })
  it('says what the correction does, and sends only what the letter says', () => {
    expect(correctionLine({ ...was, no: '9872' }, was).text).toBe('Takes effect at once')
    expect(correctionLine(toRejected, was).tone).toBe('bad')
    expect(correctionLine(was, toRejected).tone).toBe('good')
    const form = { ...toRejected, category: 'ict_coverage', owner: 'NwgPlanning', comment: ' far ', reason: ' Wrong letter ' }
    expect(correctionProblems(form, was, TODAY)).toEqual({})
    expect(correctionBody(form, 'r1')).toEqual({
      techs: form.picks, letter_no: '9871', letter_date: '2026-12-01', category: 'ict_coverage', owner: 'NwgPlanning', comment: 'far', reason: 'Wrong letter', request_id: 'r1',
    })
  })
})

describe('the approval journey', () => {
  const ict = { authority: 'ICT', tone: 'good', holder: null, days: 0 }
  const cra = { authority: 'CRA', tone: 'none', holder: 'With Huawei', days: 3 }
  it('shows an approved drive test as a drive test, not as an approval of ICT or CRA', () => {
    expect(markOf('dt_approved')).toEqual({ tone: 'ink', icon: 'car' })
    expect(markOf('approved').tone).toBe('good')
  })
  it('ends with what each open authority still waits for', () => {
    expect(openEnds([ict, cra], '')).toEqual([{ authority: 'CRA', title: 'Waiting for the CRA result', holder: 'With Huawei', days: 3 }])
    expect(openEnds([ict, cra], 'ICT')).toEqual([])
    expect(openEnds([{ ...cra, tone: 'check' }, { ...ict, tone: 'bad' }], '').map((end) => end.title)).toEqual(['Waiting for the check by MTN', 'Waiting to be recovered'])
  })
})

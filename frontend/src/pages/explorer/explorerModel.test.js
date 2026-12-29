import { describe, expect, it } from 'vitest'
import { lateText, orderVillages, sideName, stageMarks, stageName, stageOf, workflowActions } from './explorerModel'
import { asOwner } from '../../../e2e/assignFixtures.js'
import { side, village } from './fixtures'
import { userWithAccess } from '../../test/seededAccess'

const as = (role) => userWithAccess({ role: { name: role } })

describe('orderVillages', () => {
  it('puts rejected first, then pending, then approved -- the worse side decides -- then village code', () => {
    const approved = village('V1', side('approved'), side('approved'))
    const pendingB = village('V3', side('pending', { days: 9 }), side('approved'))
    const pendingA = village('V2', side('approved'), side('pending', { days: 2 }))
    const rejected = village('V5', side('approved'), side('rejected'))
    expect(orderVillages([approved, pendingB, pendingA, rejected]).map((v) => v.code)).toEqual(['V5', 'V2', 'V3', 'V1'])
  })
})

describe('the stages in words', () => {
  it('fills six marks: done, the open one, and the rest', () => {
    expect(stageMarks('on_air')).toEqual(['now', '', '', '', '', ''])
    expect(stageMarks('sent_to_ict')).toEqual(['did', 'did', 'did', 'did', 'now', ''])
    expect(stageMarks('done')).toEqual(Array(6).fill('did'))
  })

  it('names the stage of a site page, and how late it is', () => {
    expect(stageName(stageOf({ step: 'on_air', state: 'in_progress' }))).toBe('Not on air')
    expect(stageName(stageOf({ step: 'acceptance', state: 'done' }))).toBe('Accepted')
    expect([lateText(1), lateText(12)]).toEqual(['1 day late', '12 days late'])
  })

  it('says a side in one word', () => {
    expect(sideName(side('approved'))).toBe('Approved')
    expect(sideName(side('pending', { phase: 'not_filed' }))).toBe('Not filed')
    expect(sideName(side('rejected'))).toBe('Rejected')
  })
})

describe('workflowActions', () => {
  it('offers each old form where the old page did', () => {
    expect(workflowActions(as('PM'), { current_stage: 'Ready for Assignment' }).assign).toBe(true)
    expect(workflowActions(as('Coordinator'), { current_stage: 'Ready for Assignment' }).assign).toBe(false)
    expect(workflowActions({ access: asOwner(as('Coordinator').access) }, { current_stage: 'Ready for Assignment' }).assign).toBe(true)
    expect(workflowActions(as('PM'), { current_stage: 'DT Done' }).assign).toBe(false)
    expect(workflowActions(as('PM'), { current_stage: 'Assigned' })).toMatchObject({ submitDt: true, returnToCoordinator: false })
    expect(workflowActions(as('Contractor'), { current_stage: 'Assigned' })).toMatchObject({ submitDt: true, returnToCoordinator: true })
    expect(workflowActions(as('PM'), { current_stage: 'DT Submitted', active_drive_test_id: 3 }).review).toBe(true)
    expect(Object.values(workflowActions(as('Viewer'), { current_stage: 'Assigned' })).some(Boolean)).toBe(false)
  })
})

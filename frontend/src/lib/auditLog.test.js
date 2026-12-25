// Turning an audit row into a sentence. What it renders was written elsewhere
// (actions and reasons of the backend), so the failure to guard against is not
// a crash but a row that says nothing useful about a real event.
import { describe, expect, it } from 'vitest'
import { auditWords, describeAuditEntry } from './auditLog'

const base = { user_full_name: 'Maryam', entity_type: 'WorkItem', entity_id: 7, new_value: {}, action: 'UPDATED', result: 'Success' }

describe('auditWords', () => {
  it('splits a row into who did it and what they did', () => {
    expect(auditWords(base)).toEqual({ who: 'Maryam', did: 'updated work item #7' })
  })

  it('says System when the actor is gone', () => {
    expect(auditWords({ ...base, user_full_name: null }).who).toBe('System')
  })

  it.each([
    ['access.role_grant_changed', { role: 'PM' }, 'changed what the role “PM” opens'],
    ['access.user_override_changed', {}, 'changed what a person opens'],
    ['contractor.created', { name: 'Towers Co' }, 'added the contractor “Towers Co”'],
    ['today.unknown_name_closed', { username: 'j.doe' }, 'closed the sign-ins as “j.doe”'],
    ['backup_file.downloaded', { filename: 'uep-export.dump.enc' }, 'downloaded a backup file of all data'],
    ['BACKUP_CONFIRMED', { confirmed_on: '2026-12-20' }, 'confirmed the backup of 2026-12-20'],
  ])('phrases %s', (action, new_value, did) => {
    expect(auditWords({ ...base, action, new_value }).did).toBe(did)
  })
})

describe('describeAuditEntry', () => {
  it('names who tried to sign in when the name has no account', () => {
    expect(describeAuditEntry({
      ...base, user_full_name: null, entity_type: 'User', action: 'LOGIN_FAILED', new_value: { username: 'j.doe' }, reason: 'Unknown user',
    })).toBe('j.doe failed to sign in (Unknown user)')
  })

  it('adds up what an erase removed', () => {
    expect(describeAuditEntry({ ...base, entity_type: 'CpmDataWipe', entity_id: null, action: 'DATA_WIPED', new_value: { sites: 1200, villages: 34 } }))
      .toBe('Maryam erased all CPM data (1,234 records removed)')
  })

  it('still says something readable about an action it has never seen', () => {
    const text = describeAuditEntry({ ...base, action: 'MY_NEW_ACTION', entity_type: 'NewThing', new_value: null })
    expect(text).toBe('Maryam my new action NewThing #7')
  })

  it('has nothing to say about nothing', () => expect(describeAuditEntry(null)).toBe(''))
})

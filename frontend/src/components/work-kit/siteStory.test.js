import { describe, expect, it } from 'vitest'
import { siteEvents } from '../../../e2e/dtAppFixtures.js'
import { eventWords, pathPlace, stepNow, storyBlocks } from './siteStory'

const words = (kind, more) => eventWords({ kind, title: 'As the server says', ...more })

describe('one event', () => {
  it('says what was rejected, in the words of the contractor', () => {
    expect(words('failed', { subject: '4G', detail: '4G: no power', actor: 'Pishro', aging: '2 days' }))
      .toEqual({ icon: 'close', tone: 'bad', title: 'Rejected: 4G not normal', note: '4G: no power', by: 'Pishro', aging: '2 days' })
  })

  it('names the team that got it and the team that fixed it', () => {
    expect(words('routed', { subject: 'Temp Power', actor: 'Sara' }).title).toBe('Sent to Temp Power')
    expect(words('fixed', { subject: 'Temp Power', detail: 'Power is back' })).toMatchObject({ title: 'Fixed by Temp Power', note: 'Power is back', tone: 'good' })
  })

  it('does not say one name twice', () => {
    expect(words('assigned', { subject: 'Pishro', actor: 'Pishro' })).toMatchObject({ note: 'Pishro', by: null })
  })

  it('counts the reports of a drive test, and puts the reason in the title when it came back', () => {
    expect(words('dt_submitted', { subject: '1' }).note).toBe('1 SSV report')
    expect(words('dt_rejected', { detail: 'Wrong route' })).toMatchObject({ title: 'Sent back: Wrong route', note: null })
  })

  it('keeps the title of a kind it does not know', () => {
    expect(words('new_kind').title).toBe('As the server says')
  })
})

describe('the story', () => {
  it('is one block per round, newest first', () => {
    expect(storyBlocks(siteEvents).map((b) => [b.name, b.events.length]))
      .toEqual([['Health check, round 2', 3], ['Health check, round 1', 4], ['Start', 1]])
    expect(storyBlocks([])).toEqual([])
  })
})

describe('where the site is', () => {
  it('names the teams that fix it', () => {
    expect(stepNow({ step: 'fixing', teams: ['Temp Power', 'NWG RND'] })).toBe('Problematic, Temp Power and NWG RND')
    expect(stepNow({ step: 'dt_done' })).toBe('Drive-tested, not submitted')
  })

  it('has a place on the path', () => {
    expect(pathPlace('fixing')).toEqual({ at: 1, state: 'bad' })
    expect(pathPlace('dt_review')).toEqual({ at: 2, state: 'now' })
    expect(pathPlace('submitted')).toEqual({ at: 3, state: 'all' })
  })
})

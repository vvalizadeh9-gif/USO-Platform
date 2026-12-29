import { describe, expect, it } from 'vitest'
import { blankDraft, changesOf, problemsOf, wireOf } from './correctModel'
import { LISTS, siteOf } from './fixtures'

const draft = (more) => ({ ...blankDraft(), ...more })
const told = (more, sites = [siteOf()]) => changesOf(sites, draft(more), LISTS)
const lines = (more, sites) => told(more, sites).map((c) => [c.name, c.from, c.to])
const card = (slot, name = 'new.pdf', more = {}) => ({ key: name, slot, name, status: 'ready', token: `t-${name}`, ...more })
const side = (more) => ({ ...blankDraft().ict, ...more })

describe('what changes', () => {
  it('names the old and the new value, and a province in English', () => {
    expect(lines({ dt: { contractor: 'Infinitel' }, site: { province: 'تهران', county: 'Ahar' } })).toEqual([
      ['DT contractor', 'Raad', 'Infinitel'], ['Province', 'East Azerbaijan', 'Tehran']])
  })

  it('leaves out a day or a problem that the result does not have', () => {
    expect(lines({ dt: { result: 'Ongoing', date: '1405/07/01', category: 'Road blocked' } })).toEqual([['Drive test', 'Done', 'Ongoing']])
  })

  it('tells a result line by line, and sends it once', () => {
    const changes = told({ ict: side({ ids: [1], picks: { '4G': 'Rejected' }, no: 'ICT-70', date: '1405/06/20', category: 'Weak signal', owner: 'RAN', comment: 'Low RSRP' }) })
    expect(changes.map((c) => [c.name, c.from, c.to])).toEqual([
      ['ICT, V1', 'Approved', 'Rejected'], ['ICT reason, V1', 'Empty', 'Weak signal'],
      ['ICT owner, V1', 'Empty', 'RAN team'], ['ICT comment, V1', 'Empty', 'Low RSRP']])
    expect(wireOf(changes)).toEqual([{ part: 'ict', site: 7, village: 1, key: undefined, value: {
      techs: { '4G': 'Rejected' }, no: 'ICT-70', date: '1405/06/20', category: 'Weak signal', owner: 'RAN', comment: 'Low RSRP', files: { remove: [], add: [] } } }])
  })

  it('a village that waits again has no letter', () => {
    const [change] = wireOf(told({ ict: side({ ids: [1], picks: { '4G': 'Waiting' }, no: 'ICT-70', date: '1405/06/20' }) }))
    expect(change.value).toMatchObject({ techs: { '4G': 'Waiting' }, no: '', date: '' })
  })
})

describe('files', () => {
  it('replaces a file of a letter and keeps its result and its letter', () => {
    const changes = told({ ict: side({ ids: [1] }), gone: ['ict:aaa'], uploads: [card('ict')] })
    expect(changes.map((c) => [c.name, c.from, c.to])).toEqual([['ICT files, V1', 'letter-70.pdf', 'new.pdf']])
    expect(wireOf(changes)[0].value).toMatchObject({ techs: { '4G': 'Approved' }, no: 'ICT-70', files: { remove: [31], add: ['t-new.pdf'] } })
  })

  it('gives no file to a village that waits', () => {
    expect(told({ ict: side({ ids: [2] }), uploads: [card('ict')] })).toEqual([])
  })

  it('adds, replaces and removes an SSV report', () => {
    expect(lines({ uploads: [card('report:2', 'two.zip')] })).toEqual([['SSV report, V2', 'Empty', 'two.zip']])
    expect(wireOf(told({ uploads: [card('report:1', 'one.zip')] }))[0].value).toEqual({ add: 't-one.zip', remove: true })
    expect(wireOf(told({ gone: ['report:1'] }))[0].value).toEqual({ add: null, remove: true })
  })

  it('waits for an upload, and does not pass over one that failed', () => {
    const problem = (status) => problemsOf([siteOf()], draft({ uploads: [card('cra', 'x.pdf', { status })] })).cra?.files
    expect(problem('uploading')).toMatch(/Wait/)
    expect(problem('error')).toMatch(/Remove/)
    expect(problem('ready')).toBeUndefined()
  })
})

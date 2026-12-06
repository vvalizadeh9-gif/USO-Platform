import { describe, expect, it } from 'vitest'
import { contractorStatus, staffStatus } from './statusFixture'
import {
  asOfText,
  columnFigures,
  drillParams,
  fmtN,
  groupTotal,
  isLate,
  modeOf,
  ownerLabel,
  pushKeys,
  rowAria,
  shownGroups,
  statusScope,
  tileAria,
} from './statusModel'

describe('formatting', () => {
  it('shows zero as a dash and others with thousands separators', () => {
    expect(fmtN(0)).toBe('–')
    expect(fmtN(4433)).toBe('4,433')
  })

  it('writes the as-of day in English, whatever the browser zone', () => {
    expect(asOfText('2026-12-02')).toBe('As of Wed, 2 Dec 2026')
    expect(asOfText(null)).toBe('')
  })

  it('reds a wait over 60 days, not 60 itself', () => {
    expect([isLate(60), isLate(61), isLate(null)]).toEqual([false, true, false])
  })
})

describe('owners', () => {
  it('reads a contractor\'s own work as You, and a team by its label', () => {
    expect(ownerLabel('Contractor', true)).toBe('You')
    expect(ownerLabel('Contractor', false)).toBe('Contractor')
    expect(ownerLabel('CpgPower', false)).toBe('CPG Power')
    expect(ownerLabel('PM / coordinator', true)).toBe('PM / coordinator')
  })
})

describe('Push', () => {
  const rows = [
    { key: 'a', villages: 820, oldest_days: 63 },
    { key: 'b', villages: 640, oldest_days: 12 },
    { key: 'c', villages: 230, oldest_days: 94 },
    { key: 'd', villages: 50, oldest_days: null },
  ]

  it('marks the two with the most villages x the longest wait', () => {
    expect([...pushKeys(rows)].sort()).toEqual(['a', 'c'])
  })

  it('never marks a row with no date', () => {
    expect(pushKeys([{ key: 'x', villages: 9, oldest_days: null }]).size).toBe(0)
  })
})

describe('By reason and By owner', () => {
  const dt = staffStatus.columns.dt

  it('groups the server rows, with each group counted once', () => {
    const groups = shownGroups(dt, 'reason', false)
    expect(groups.map((g) => [g.title, g.rows.length, groupTotal(g)])).toEqual([
      ['In progress', 3, '1,710 villages'],
      ['Problematic', 2, '420 villages'],
    ])
    expect(groups[1].tone).toBe('bad')
  })

  it('puts the owner on the second line unless it only repeats the name', () => {
    const [progress] = shownGroups(dt, 'reason', false)
    expect(progress.rows[0]).toMatchObject({ name: 'With contractor', second: 'Contractor' })
  })

  it('lists the owners with their reasons, the bar split by tone', () => {
    const [group] = shownGroups(staffStatus.columns.ict, 'owner', false)
    const contractor = group.rows[0]
    expect(contractor).toMatchObject({ name: 'Contractor', second: 'Waiting for feedback · Contractor fix', villages: 333 })
    expect(contractor.segs).toEqual([{ tone: 'waiting', n: 310 }, { tone: 'bad', n: 23 }])
    expect(contractor.drill).toEqual({ owner: 'Contractor' })
  })

  it('reads "You" in a contractor\'s own view, and hides the owner on province lines', () => {
    const [yours, handed] = shownGroups(contractorStatus.columns.dt, 'reason', true)
    expect(yours.rows[0].second).toBe('12 over SLA')
    expect(yours.rows[1].second).toBe('')
    expect(yours.rows[0].persian).toBe(true)
    expect(handed.rows[0].second).toBe('PM / coordinator')
    const [byOwner] = shownGroups(contractorStatus.columns.dt, 'owner', true)
    expect(byOwner.rows.map((r) => r.name)).toEqual(['You', 'PM / coordinator'])
  })
})

describe('aria and queries', () => {
  it('describes a tile and a row in full', () => {
    expect(tileAria(staffStatus.chain[3])).toBe('ICT approved: 1890 villages, 700 sites, 78% of DT done')
    expect(tileAria(staffStatus.chain[0])).toBe('Total assigned: 5233 villages, 2400 sites')
    const [row] = shownGroups(staffStatus.columns.dt, 'reason', false)[0].rows
    expect(rowAria(row, true)).toBe(
      'With contractor, Contractor: 820 villages, 400 sites, oldest 63 days, push first',
    )
  })

  it('builds the scope, mode and drill queries', () => {
    expect(statusScope({ lens: 'rm', key: 'Pirayesh' })).toBe('rm:Pirayesh')
    expect(statusScope({ lens: 'country', key: null })).toBeUndefined()
    expect(modeOf('owner')).toBe('owner')
    expect(modeOf('nonsense')).toBe('reason')
    expect(drillParams({ column: 'dt', reason: 'Health check', owner: 'Contractor' }, 'rm:X'))
      .toEqual({ column: 'dt', reason: 'Health check', owner: 'Contractor', scope: 'rm:X' })
    expect(drillParams({ column: 'on_air' })).toEqual({ column: 'on_air' })
  })

  it('writes a column header from its figures', () => {
    expect(columnFigures(staffStatus.columns.dt)).toEqual({ villages: 1930, sites: 937, share: '44% of on air' })
  })
})

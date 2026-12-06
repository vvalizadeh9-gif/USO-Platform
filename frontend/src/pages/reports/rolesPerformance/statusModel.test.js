import { describe, expect, it } from 'vitest'
import { contractorStatus, staffStatus } from './statusFixture'
import {
  asOfText,
  boxRows,
  exportAria,
  holderRows,
  isBad,
  drillParams,
  fmtN,
  groupTotal,
  modeOf,
  ownerLabel,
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
})

describe('owners', () => {
  it('reads a contractor\'s own work as You, and a team by its label', () => {
    expect(ownerLabel('Contractor', true)).toBe('You')
    expect(ownerLabel('Contractor', false)).toBe('Contractor')
    expect(ownerLabel('CpgPower', false)).toBe('CPG Power')
    expect(ownerLabel('PM / coordinator', true)).toBe('PM / coordinator')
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
    expect(rowAria(row)).toBe('With contractor, Contractor: 820 villages, 400 sites')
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

  it('words an export for a screen reader, singular for one', () => {
    expect(exportAria('ICT', 'Waiting', 95)).toBe('Export ICT · Waiting – 95 villages to Excel')
    expect(exportAria('ICT', 'Waiting', 1, 'sites')).toBe('Export ICT · Waiting – 1 site to Excel')
  })

  it('carries the lens group into the drill query', () => {
    expect(drillParams({ column: 'dt', group_by: 'region', group_key: 'North' }, 'rm:X'))
      .toEqual({ column: 'dt', group_by: 'region', group_key: 'North', scope: 'rm:X' })
  })
})

describe('the box rows and the side panel rows', () => {
  it('lists every reason in one list, red only when all of it is problematic or rejected', () => {
    const rows = boxRows(staffStatus.columns.dt, 'reason', false)
    expect(rows.map((r) => [r.name, isBad(r)])).toEqual([
      ['With contractor', false], ['Health check', false], ['Not started', false],
      ['Temp Power', true], ['Pending Site Dev.', true],
    ])
    expect(isBad({ segs: [{ tone: 'waiting', n: 1 }, { tone: 'bad', n: 1 }] })).toBe(false)
  })

  it('shares each holder against the total, and marks nobody-owns rows', () => {
    const rows = holderRows([{ name: 'Amir', villages: 75, sites: 1 }, { name: 'Unattributed', villages: 25, sites: 3 }], 100)
    expect(rows.map((r) => [r.name, r.count, r.share, r.attribution, r.sub])).toEqual([
      ['Amir', 75, 75, 'owned', '1 site'], ['Unattributed', 25, 25, 'unowned', '3 sites'],
    ])
    expect(holderRows([{ name: 'X', villages: 0, sites: 0 }], 0)[0].share).toBeNull()
  })
})

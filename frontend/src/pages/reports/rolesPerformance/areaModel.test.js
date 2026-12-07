import { describe, expect, it } from 'vitest'
import {
  alertOf, bottleneckOf, csvName, datasetCsv, decorate, stagePct, statusOf, toCsv, visibleRows,
} from './areaModel'

const st = (eligible, dt, ict, cra, full) => ({
  eligible,
  dt: { approved: dt, pending: eligible - dt },
  ict: { approved: ict, pending: eligible - ict },
  cra: { approved: cra, pending: eligible - cra },
  full: { approved: full, pending: eligible - full },
})

describe('areaModel', () => {
  it('reads a stage as a share of eligible, null when none is eligible', () => {
    expect(stagePct(st(200, 150, 100, 80, 50), 'full')).toBe(25)
    expect(stagePct(st(0, 0, 0, 0, 0), 'full')).toBeNull()
  })

  it('classifies Full % against the scope: Lag 10 points under, Watch under, else On track', () => {
    expect(statusOf(st(100, 90, 80, 70, 40), 50)).toBe('lag')
    expect(statusOf(st(100, 90, 80, 70, 45), 50)).toBe('watch')
    expect(statusOf(st(100, 90, 80, 70, 50), 50)).toBe('ok')
    expect(statusOf(st(0, 0, 0, 0, 0), 50)).toBe('ok')
  })

  it('finds the stage before Full with the most pending', () => {
    expect(bottleneckOf(st(100, 90, 60, 70, 50))).toBe('ict')
    expect(bottleneckOf(st(100, 50, 60, 70, 50))).toBe('dt')
  })

  it('tints only the bottleneck, and Full when lagging', () => {
    const lag = { status: 'lag', bottleneck: 'cra' }
    expect(alertOf(lag, 'cra')).toBe('lag')
    expect(alertOf(lag, 'full')).toBe('lag')
    expect(alertOf(lag, 'dt')).toBeNull()
    expect(alertOf({ status: 'watch', bottleneck: 'dt' }, 'full')).toBeNull()
    expect(alertOf({ status: 'ok', bottleneck: 'dt' }, 'dt')).toBeNull()
  })

  it('filters and sorts the rows', () => {
    const rows = decorate([
      { name: 'Qom', stages: st(100, 90, 80, 70, 40) },
      { name: 'Fars', stages: st(300, 290, 280, 270, 200) },
      { name: 'Ilam', stages: st(50, 20, 10, 10, 5) },
    ], st(450, 400, 370, 350, 245))
    expect(visibleRows(rows).map((r) => r.name)).toEqual(['Fars', 'Qom', 'Ilam'])
    expect(visibleRows(rows, { sort: 'fullPct' }).map((r) => r.name)).toEqual(['Ilam', 'Qom', 'Fars'])
    expect(visibleRows(rows, { sort: 'alpha' }).map((r) => r.name)).toEqual(['Fars', 'Ilam', 'Qom'])
    expect(visibleRows(rows, { lagging: true }).map((r) => r.name)).toEqual(['Qom', 'Ilam'])
    expect(visibleRows(rows, { query: 'IL' }).map((r) => r.name)).toEqual(['Ilam'])
  })

  it('writes CSV that reconciles, quoting where needed', () => {
    const rows = decorate([{ name: 'A, B', stages: st(10, 8, 6, 4, 2) }], st(10, 8, 6, 4, 2))
    const csv = toCsv(rows, 'province')
    const [head, line] = csv.split('\n')
    expect(head).toBe('province,Eligible,DT approved,DT pending,DT %,ICT approved,ICT pending,ICT %,'
      + 'CRA approved,CRA pending,CRA %,Full approved,Full pending,Full %,Status')
    expect(line).toBe('"A, B",10,8,2,80.0,6,4,60.0,4,6,40.0,2,8,20.0,On track')
    expect(datasetCsv([{ breakdown: 'rm', rows }])).toMatch(/^Regional managers\nregional manager,/)
    expect(csvName('Whole country', 'CRA regions')).toBe('UEP-area-Whole-country-CRA-regions.csv')
  })
})

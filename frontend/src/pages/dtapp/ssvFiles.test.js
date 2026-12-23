import { describe, expect, it } from 'vitest'
import { matchFiles } from './ssvFiles'

const VILLAGES = [{ id: 1, code: '12' }, { id: 2, code: '1234' }, { id: 3, code: null }]
const file = (name, size = 10) => ({ name, size })

describe('files to their villages', () => {
  it('goes by the ID in the name, the longest first', () => {
    const [short, long] = [file('SSV_12.pdf'), file('SSV_1234.pdf')]
    expect(matchFiles(VILLAGES, [long, short])).toEqual({ reports: { 1: { file: short }, 2: { file: long } }, lost: [] })
  })

  it('names the files it cannot place', () => {
    expect(matchFiles(VILLAGES, [file('report.pdf')])).toEqual({ reports: {}, lost: ['report.pdf'] })
  })

  it('puts any name on the village it was added to', () => {
    const report = file('report.pdf')
    expect(matchFiles(VILLAGES, [report], VILLAGES[2]).reports).toEqual({ 3: { file: report } })
  })

  it('says why a file cannot be the report', () => {
    expect(matchFiles(VILLAGES, [file('SSV_12.docx')]).reports[1].error).toMatch(/not a PDF, XLSX or ZIP/)
  })
})

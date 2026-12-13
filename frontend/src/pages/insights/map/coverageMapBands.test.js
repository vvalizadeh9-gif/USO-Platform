// UEP-48: the map's six teal bands, their label inks (both themes) and the
// CSS that draws them.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BANDS, bandIndex, contrast, finding, labelX, ranked, shortName, stepFrom } from './coverageMap'

const css = readFileSync(resolve(process.cwd(), 'src/styles/uep-tokens.css'), 'utf-8')

describe('coverage map bands', () => {
  // The ramp and its label inks, as uep-tokens.css declares them for each theme.
  const light = css.split('.ins, body.light .ins {')[1].split('}')[0]
  const dark = css.split('\nbody.dark .ins {')[1].split('}')[0]
  const read = (block, name) => block.match(new RegExp(`--${name}: (#[0-9a-f]{6});`))?.[1]

  it('are six fixed bands, each with a fill and a label ink in both themes', () => {
    expect(BANDS).toHaveLength(6)
    for (const block of [light, dark]) {
      BANDS.forEach((_, i) => {
        expect(read(block, `f${i}`)).toMatch(/^#/)
        expect(read(block, `f-ink-${i}`)).toMatch(/^#/)
      })
    }
  })

  it('pick a label ink that reaches 4.5:1 on every fill, light and dark', () => {
    for (const block of [light, dark]) {
      BANDS.forEach((_, i) => expect(contrast(read(block, `f${i}`), read(block, `f-ink-${i}`))).toBeGreaterThanOrEqual(4.5))
    }
  })

  it('keep the petrol ramp light to dark in the light theme', () => {
    expect(read(light, 'f0')).toBe('#eef1ef')
    expect(read(light, 'f5')).toBe('#164c44')
  })

  it('maps a rate to its band; a low sample is not compared', () => {
    expect(bandIndex({ reached: 100, stopped: 90 })).toBe(0)
    expect(bandIndex({ reached: 100, stopped: 5 })).toBe(5)
    expect(bandIndex({ reached: 3, stopped: 0, low_sample: true })).toBeNull()
    expect(bandIndex({ reached: 0, stopped: 0 })).toBeNull()
  })
})

describe('map wording', () => {
  const rows = [
    { id: 'a', name: 'Tehran', rate: 80, rank: 3, of: 3 },
    { id: 'b', name: 'North Khorasan', rate: 41, rank: 1, of: 3 },
    { id: 'c', name: 'Qom', rate: null, rank: null, of: 3 },
    { id: 'd', name: 'Fars', rate: 60, rank: 2, of: 3 },
  ]

  it('states the finding in the card title', () => {
    expect(finding('ict', 64, rows)).toBe('ICT: 64% approved nationally; North Khorasan lowest at 41%')
  })

  it('ranks lowest first, the shapes not compared last', () => {
    expect(ranked(rows).map((r) => r.id)).toEqual(['b', 'd', 'a', 'c'])
  })

  it('steps to the next lower and higher rate, and stops at the ends', () => {
    expect(stepFrom(rows, 'd', -1)).toBe('b')
    expect(stepFrom(rows, 'd', 1)).toBe('a')
    expect(stepFrom(rows, 'b', -1)).toBeNull()
    expect(stepFrom(rows, 'c', 1)).toBeNull()
  })

  it('shortens long names and keeps a label inside the map', () => {
    expect(shortName('Sistan & Baluchestan')).toBe('Sistan & B.')
    expect(shortName('Tehran')).toBe('Tehran')
    expect(labelX(2, 'W. Azerbaijan', true, 1000)).toBeGreaterThan(40)
    expect(labelX(999, 'Khorasan', true, 1000)).toBeLessThan(1000)
  })
})

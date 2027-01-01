// UEP-77: the arithmetic and the words of the Map, and its twelve colours.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  BANDS, LAYERS, bandNames, figuresOf, fileName, firstSort, fmtShare, isBehind, layerOf, measureOf, neighbour,
  nextSort, pendingSelection, regionDrift, rowsFor, shortName, sizeOf, sortRows, toneOf, unplacedRows,
} from './coverageMap'
import { placeLabels, seaBoxes } from './mapLabels'
import iranMap from './iranMap.json'

const css = readFileSync(resolve(process.cwd(), 'src/styles/uep-tokens.css'), 'utf-8')
const colour = (name) => css.match(new RegExp(`--uep-${name}: (#[0-9a-f]{6})`))?.[1]

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a, b) {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (light + 0.05) / (dark + 0.05)
}

const part = (approved, reached) => ({ approved, reached })
const step = (done, of, more = {}) => ({ stopped: of - done, reached: of, low_sample: of < 10, sites: part(done, of), villages: part(done * 2, of * 2), ...more })
const place = (key, figures, more = {}) => ({ key, name: key, region: 'North', attribution: 'owned', detail: { delivery: { assigned: { sites: 200, villages: 400 } } }, ict: figures, dt: figures, cra: figures, ...more })

describe('the colours', () => {
  it.each(['air', 'done', 'pending'])('of %s run light to dark, and every label on them reaches 4.5:1', (tone) => {
    const fills = Array.from({ length: BANDS }, (_, i) => colour(`map-${tone}-${i}`))
    const light = fills.map(luminance)
    expect([...light].sort((a, b) => b - a)).toEqual(light)
    // The name is ink on the first three steps and white on the darkest.
    fills.forEach((fill, i) => expect(contrast(fill, i < 3 ? '#1a1a1a' : '#ffffff')).toBeGreaterThanOrEqual(4.5))
  })

  it('are blue on air, green done and amber pending', () => {
    expect(LAYERS.map((l) => toneOf(l, 'done'))).toEqual(['air', 'done', 'done', 'done', 'done'])
    expect(toneOf(layerOf('onair'), 'pending')).toBe('pending')
  })
})

describe('the address', () => {
  it('falls back to Drive test and to the done share', () => {
    expect(layerOf('nonsense').key).toBe('dt')
    expect(measureOf(null)).toEqual({ state: 'done', form: 'pct' })
    expect(measureOf('left_pct')).toEqual({ state: 'done', form: 'pct' })
    expect(measureOf('pending_qty')).toEqual({ state: 'pending', form: 'qty' })
  })
})

describe('the figures', () => {
  const data = {
    provinces: [
      place('a', step(90, 100, { rank: 2, of: 2 })),
      place('b', step(500, 1000, { rank: 1, of: 2 })),
      place('few', step(3, 4, { rank: null, of: 2 })),
      { ...place(null, step(1, 30)), attribution: 'unknown_province' },
    ],
    regions: [place('North', step(5, 100)), { ...place('Unmapped province', step(1, 20)), attribution: 'unmapped' }],
  }
  const by = (measure) => Object.fromEntries(rowsFor(data, layerOf('ict'), measureOf(measure)).rows.map((r) => [r.id, r.value]))

  it('are done and pending, as a share and as a number', () => {
    expect(by('done_pct')).toEqual({ a: 90, b: 50, few: 75 })
    expect(by('pending_pct')).toEqual({ a: 10, b: 50, few: 25 })
    expect(by('done_qty')).toEqual({ a: 90, b: 500, few: 3 })
    expect(by('pending_qty')).toEqual({ a: 10, b: 500, few: 1 })
  })

  it('colour a share between the lowest and the highest place, and a number by quarters of the largest', () => {
    const of = (measure) => rowsFor(data, layerOf('ict'), measureOf(measure))
    expect(of('done_pct').rows.map((r) => r.band)).toEqual([3, 0, null])
    expect(bandNames('pct', of('done_pct').scale)).toEqual(['50 to 60%', '60 to 70%', '70 to 80%', '80 to 90%'])
    expect(of('done_qty').rows.map((r) => r.band)).toEqual([0, 3, 0])
    expect(bandNames('qty', of('done_qty').scale)).toEqual(['0 to 124', '125 to 249', '250 to 374', '375 to 500'])
  })

  it('rank from the best, and not at all with too few to compare', () => {
    expect(rowsFor(data, layerOf('ict'), measureOf()).rows.map((r) => r.rank)).toEqual([1, 2, null])
  })

  it('keep what has no place as one grey line of its own', () => {
    expect(unplacedRows(data, layerOf('ict'), measureOf()).map((r) => [r.name, r.count])).toEqual([['No province', 1]])
    expect(unplacedRows(data, layerOf('cra'), measureOf()).map((r) => r.name)).toEqual(['No CRA region'])
  })

  it('say both sizes of a step, and a dash where there is nothing', () => {
    expect(sizeOf(data.provinces[0], 'ict')).toEqual({ sites: 90, villages: 180 })
    expect(sizeOf(data.provinces[0], 'total')).toEqual({ sites: 200, villages: 400 })
    expect(fmtShare(figuresOf(place('x', step(0, 0)), 'ict').rate)).toBe('–')
  })
})

describe('the list', () => {
  const row = (name, count, rate, few = false) => ({ name, count, rate, figures: { few } })
  const rows = [row('Fars', 50, 80), row('Qom', 1, 10, true), row('Yazd', 90, 40)]
  const names = (sort) => sortRows(rows, sort).map((r) => r.name)

  it('opens on what needs attention, too few to compare last', () => {
    expect(names(firstSort(measureOf('done_pct')))).toEqual(['Yazd', 'Fars', 'Qom'])
    expect(names(firstSort(measureOf('pending_pct')))).toEqual(['Fars', 'Yazd', 'Qom'])
    expect(names(firstSort(measureOf('pending_qty')))).toEqual(['Yazd', 'Fars', 'Qom'])
  })

  it('turns round when a header is pressed again', () => {
    expect(nextSort({ key: 'rate', dir: 1 }, 'rate')).toEqual({ key: 'rate', dir: -1 })
    expect(nextSort({ key: 'rate', dir: 1 }, 'name')).toEqual({ key: 'name', dir: 1 })
  })

  it('is red below the whole when done, above it when pending', () => {
    expect([isBehind(40, 50), isBehind(60, 50), isBehind(60, 50, 'pending'), isBehind(40, 50, 'pending')]).toEqual([true, false, true, false])
    // Compared as they are read: 49.6 and 50.4 are both 50%.
    expect(isBehind(49.6, 50.4)).toBe(false)
  })
})

describe('the details', () => {
  it('ask for what the layer has pending, a region by its provinces', () => {
    const text = (layer, chosen) => pendingSelection(layerOf(layer), chosen).map(({ key, value }) => `${key}:${value}`)
    expect(text('onair', null)).toEqual(['col:on_air_pending'])
    expect(text('dt', { id: 'فارس' })).toEqual(['col:dt', 'onair:yes', 'province:فارس'])
    expect(text('cra', { id: 'South', row: { provinces: ['فارس', 'بوشهر'] } })).toEqual(['col:cra', 'province:فارس', 'province:بوشهر'])
    expect(text('both', null)).toEqual(['col:both_pending'])
  })
})

describe('the map', () => {
  it('moves by arrow keys to a near shape in that direction', () => {
    const ids = Object.keys(iranMap.regions)
    const east = neighbour(iranMap.regions, ids, 'Central', 'ArrowRight')
    expect(iranMap.regions[east].label[0]).toBeGreaterThan(iranMap.regions.Central.label[0])
    expect(neighbour(iranMap.regions, ids, 'Central', 'Enter')).toBeNull()
  })

  it('gives every shape a label and lets none touch another', () => {
    for (const type of [14, 18, 24]) {
      const labels = Object.entries(iranMap.provinces).map(([id, s]) => ({ id, name: shortName(s.en), value: '100%', path: s.path, at: s.label }))
      expect(placeLabels(labels, type, { chosen: null, taken: seaBoxes(type) })).toHaveLength(31)
    }
  })

  it('names the provinces whose region moved after it was drawn', () => {
    const rows = [{ key: 'تهران', name: 'Tehran', region: 'Central' }, { key: 'قم', name: 'Qom', region: iranMap.provinces['قم'].region }]
    expect(regionDrift(rows, iranMap)).toEqual([{ name: 'Tehran', now: 'Central' }])
  })
})

it('names a file with letters, numbers and dashes', () => {
  expect(fileName(['ICT pending', 'Sistan & Baluchestan'], 'pdf', new Date(2026, 11, 22))).toBe('UEP-Map-ICT-pending-Sistan-and-Baluchestan-2026-12-22.pdf')
})

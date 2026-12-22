import { describe, expect, it } from 'vitest'
import { cardsFor, holdersOf, lensOf, partsOf, scaleText, shareText, squaresOf, stateOf, sumOf, sumWarning, whyNobody } from './model'

const sizes = (...numbers) => {
  const squares = squaresOf(numbers.map((n) => ({ n })))
  expect(squares).toHaveLength(100)
  return numbers.map((_, part) => squares.filter((at) => at === part).length)
}

describe('the 100 squares', () => {
  it('are one percent each', () => {
    expect(sizes(1391, 0, 3042)).toEqual([31, 0, 69])
    expect(sizes(318, 108, 2643)).toEqual([10, 4, 86])
  })
  it('are all grey for a gap of 0 and for a base of 0', () => {
    expect(sizes(0, 0, 500)).toEqual([0, 0, 100])
    expect(sizes(0, 0, 0)).toEqual([0, 0, 100])
  })
  it('are all red when the gap is everything', () => {
    expect(sizes(3042, 0, 0)).toEqual([100, 0, 0])
  })
  it('show a single village, whichever part it is in', () => {
    expect(sizes(1, 0, 4432)).toEqual([1, 0, 99])
    expect(sizes(1, 1, 4431)).toEqual([1, 1, 98])
    expect(sizes(4432, 0, 1)).toEqual([99, 0, 1])
    expect(sizes(4431, 1, 1)).toEqual([98, 1, 1])
  })
  it('fill up for a base under 100', () => {
    expect(sizes(1, 0, 2)).toEqual([33, 0, 67])
  })
})

it('splits a gap into missing, unclear and the rest', () => {
  expect(partsOf('ict_missing_in_mojri', { count: 426, base: 3069, needs_look: 108 }).map((p) => [p.label, p.n]))
    .toEqual([['Missing', 318], ['Unclear in file', 108], ['In Mojri', 2643]])
  expect(partsOf('pending_ict', { count: 10, base: 30 }).map((p) => p.n)).toEqual([10, 0, 20])
})

it('says a share in whole percent, and never 0% for a few villages', () => {
  expect([shareText(1391, 4433), shareText(1, 4433), shareText(0, 4433), shareText(0, 0), shareText(9, 9)])
    .toEqual(['31%', '<1%', '0%', '0%', '100%'])
})

it('says what one square stands for', () => {
  expect([scaleText(4433), scaleText(4400), scaleText(100), scaleText(130), scaleText(99), scaleText(0)]).toEqual([
    '1 square ≈ 44 villages', '1 square = 44 villages', '1 square = 1 village', '1 square ≈ 1 village', '1 square = 1%', 'Nothing counted yet',
  ])
})

it('leaves the Mojri card out for a role without it', () => {
  expect(cardsFor(true)).toHaveLength(3)
  expect(cardsFor(false).map((card) => card.title)).toEqual(['Waiting for approval', 'One approved, one waiting'])
})

it('knows the groupings of a link', () => {
  expect([lensOf('rm'), lensOf('contractor'), lensOf('nonsense'), lensOf(null)]).toEqual(['rm', 'contractor', 'province', 'province'])
})

describe('the holders', () => {
  const row = (name, count, attribution = 'owned') => ({ name, count, attribution })
  const rows = [row('Unknown province', 50, 'unknown_province'), row('Fars', 9), row('Yazd', 3), row('Qom', 0), row('Unmapped province', 0, 'unmapped')]
  it('leave out those with none, and put nobody’s villages last', () => {
    expect(holdersOf(rows).map((r) => r.name)).toEqual(['Fars', 'Yazd', 'Unknown province'])
  })
  it('add up, or the page says that they do not', () => {
    expect(sumOf(rows)).toBe(62)
    expect(sumWarning(62, 62)).toBe('')
    expect(sumWarning(62, 70)).toMatch('add up to 62, not 70')
  })
  it('say why nobody owns a village', () => {
    expect(whyNobody('owned')).toBe('')
    expect(whyNobody('unknown_province')).toMatch('none of the 31')
    expect(whyNobody('unmapped', ['Alborz', 'Qom'])).toMatch('mapping: Alborz, Qom.')
    expect(whyNobody('unassigned')).toMatch('No DT SC contractor')
  })
})

it('says beside a village only what the title does not', () => {
  expect(stateOf('pending_ict', { cra_status: 'Approved' })).toBe('CRA approved')
  expect(stateOf('pending_cra', { ict_status: 'Rejected' })).toBe('ICT rejected')
  expect(stateOf('pending_cra', { ict_status: 'NotFiled' })).toBe('ICT not filed')
  expect(stateOf('ict_remained', { cra_status: 'Approved' })).toBe('')
  expect(stateOf('ict_missing_in_mojri', { mojri: 'needs_look' })).toBe('Unclear in file')
  expect(stateOf('ict_missing_in_mojri', { mojri: 'not_in_tracker' })).toBe('Missing')
})

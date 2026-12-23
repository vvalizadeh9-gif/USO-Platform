import { describe, expect, it } from 'vitest'
import { cardsFor, holdersOf, lensOf, partsOf, shareText, squareSize, squaresOf, stateOf, sumOf, sumWarning, whyNobody } from './model'

const sizes = (size, ...numbers) => {
  const squares = squaresOf(numbers.map((n) => ({ n })), size)
  return numbers.map((_, part) => squares.filter((at) => at === part).length)
}

describe('the squares', () => {
  it('stand for the same number of villages in every gap', () => {
    expect(sizes(50, 1391, 0, 3042)).toEqual([28, 0, 61])
    expect(sizes(50, 318, 108, 2643)).toEqual([6, 3, 53])
  })
  it('are all grey for a gap of 0, and none for a base of 0', () => {
    expect(sizes(5, 0, 0, 500)).toEqual([0, 0, 100])
    expect(sizes(5, 0, 0, 0)).toEqual([0, 0, 0])
  })
  it('are all red when the gap is everything', () => {
    expect(sizes(50, 3050, 0, 0)).toEqual([61, 0, 0])
  })
  it('show a single village, whichever part it is in', () => {
    expect(sizes(50, 1, 0, 4432)).toEqual([1, 0, 88])
    expect(sizes(50, 1, 1, 4431)).toEqual([1, 1, 87])
    expect(sizes(50, 4432, 0, 1)).toEqual([88, 0, 1])
    expect(sizes(50, 4431, 1, 1)).toEqual([87, 1, 1])
    expect(sizes(50, 1, 1, 1)).toEqual([1, 1, 1])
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

it('takes a round number of villages for a square, at most 100 squares for the largest base', () => {
  const sizeFor = (...bases) => squareSize(bases.map((base) => ({ base })))
  expect([sizeFor(4433, 3042), sizeFor(5000), sizeFor(5001), sizeFor(130), sizeFor(99), sizeFor(0)]).toEqual([50, 50, 100, 2, 1, 1])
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

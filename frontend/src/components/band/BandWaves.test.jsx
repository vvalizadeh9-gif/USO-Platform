import { render } from '@testing-library/react'
import { expect, it } from 'vitest'
import BandWaves from './BandWaves'

const drawn = (band) => {
  const { container, unmount } = render(band)
  const names = container.querySelector('svg').className.baseVal
  unmount()
  return names
}

it('moves a work page band on the first page of the tab only (UEP-97)', () => {
  expect(drawn(<BandWaves once />)).toBe('uep-band-waves is-once')
  expect(drawn(<BandWaves once />)).toBe('uep-band-waves is-still')
  expect(drawn(<BandWaves />)).toBe('uep-band-waves')
})

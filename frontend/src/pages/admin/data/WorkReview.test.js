import { expect, it } from 'vitest'
import { kindsText } from './WorkReview'

it('a file is called by what is in it', () => {
  const some = { new: 1 }
  expect(kindsText({ dt: some })).toBe('drive tests')
  expect(kindsText({ dt: some, ict: some, cra: some })).toBe('drive tests, ICT letters and CRA letters')
  expect(kindsText({ ict: some, cra: { new: 0 } })).toBe('ICT letters')
  expect(kindsText({})).toBe('drive tests and letters')
})

import { describe, expect, it } from 'vitest'
import { kindsText } from './WorkReview'
import { changeRow, decisionOf, takeWords } from './changes'

const change = (more) => ({ site_code: 'W1', change_type: 'site_type', field_name: 'site_type', old_value: 'Macro', new_value: null, detail: '', payload_json: null, ...more })

describe('a change in the CPM file', () => {
  it('is a line with both values', () => {
    expect(changeRow(change())).toMatchObject({ site: 'W1', what: 'Site type', from: 'Macro', to: 'None', take: true })
  })

  it('counts and names the villages that came and went', () => {
    const payload_json = JSON.stringify({ added: [{ village_code: '7001', village_name: 'Alpha' }, '7002'], removed: ['7003'] })
    expect(changeRow(change({ change_type: 'village_qty', old_value: '4', new_value: '6', payload_json })))
      .toMatchObject({ what: 'Villages', from: '4', to: '5', note: 'New: 7001 Alpha, 7002. Gone: 7003' })
  })

  it('still reads when its villages cannot be read', () => {
    expect(changeRow(change({ change_type: 'village_qty', old_value: '4', payload_json: '{', detail: 'as it was' }))).toMatchObject({ to: '4', note: 'as it was' })
  })
})

it('the button says what will happen', () => {
  const rows = (...takes) => takes.map((take) => ({ take }))
  expect(takeWords(rows(true, true))).toBe('Take all 2')
  expect(takeWords(rows(false, false))).toBe('Keep all 2')
  expect(takeWords(rows(true, false))).toBe('Take 1, keep 1')
  expect([true, false].map((take) => decisionOf({ take }))).toEqual(['Accepted', 'Ignored'])
})

it('a file is called by what is in it', () => {
  const some = { new: 1 }
  expect(kindsText({ dt: some })).toBe('drive tests')
  expect(kindsText({ dt: some, ict: some, cra: some })).toBe('drive tests, ICT letters and CRA letters')
  expect(kindsText({ ict: some, cra: { new: 0 } })).toBe('ICT letters')
  expect(kindsText({})).toBe('drive tests and letters')
})

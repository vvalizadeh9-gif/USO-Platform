import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import SsvUpload, { missingSsv, ssvProblem } from './SsvUpload'

const VILLAGES = [{ id: 1, code: 'V1', name: 'A' }, { id: 2, code: 'V2', name: 'B' }]
const file = (name, size = 10) => new File([new Uint8Array(size)], name)

describe('SSV rules', () => {
  it('takes PDF, XLSX and ZIP up to 20 MB', () => {
    expect(ssvProblem(file('a.pdf'))).toBe('')
    expect(ssvProblem(file('a.docx'))).toMatch(/not a PDF/)
    expect(ssvProblem(file('a.zip', 21 * 1048576))).toMatch(/over 20 MB/)
  })
  it('lists villages with neither a new nor a kept report', () => {
    expect(missingSsv(VILLAGES, { 1: { file: file('V1.pdf') } }, [])).toEqual([VILLAGES[1]])
    expect(missingSsv(VILLAGES, { 1: { error: 'x' } }, [2])).toEqual([VILLAGES[0]])
  })
})

describe('SsvUpload', () => {
  it('routes dropped files to the village code in their name and says what it could not place', () => {
    const onChange = vi.fn()
    const { container } = render(<SsvUpload villages={VILLAGES} reports={{}} onChange={onChange} />)
    fireEvent.change(container.querySelector('input[multiple]'), { target: { files: [file('V2-ssv.pdf'), file('other.pdf')] } })
    expect(Object.keys(onChange.mock.calls[0][0])).toEqual(['2'])
    expect(screen.getByText(/No village code in the name of other.pdf/)).toBeInTheDocument()
  })
  it('counts the villages that have a report', () => {
    render(<SsvUpload villages={VILLAGES} reports={{ 1: { file: file('V1.pdf') } }} kept={[2]} onChange={() => {}} />)
    expect(screen.getByRole('status')).toHaveTextContent('2 of 2 villages')
  })
})

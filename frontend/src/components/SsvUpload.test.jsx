import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { checkOf } from '../../e2e/dtAppFixtures.js'
import { matchFiles, missingReports, reportProblem } from '../lib/villageReport'
import SsvUpload from './SsvUpload'

const VILLAGES = [{ id: 1, code: 'V1', name: 'A' }, { id: 2, code: 'V2', name: 'B' }]
const file = (name, size = 10) => Object.defineProperty(new File(['x'], name), 'size', { value: size })
const green = { state: 'green', name: 'V1.xlsx', size: 10, check: checkOf() }

describe('the rules of a report', () => {
  it('takes Excel and ZIP up to 50 MB', () => {
    expect(reportProblem(file('a.xlsx'))).toBe('')
    expect(reportProblem(file('a.ZIP', 50 * 1048576))).toBe('')
    expect(reportProblem(file('a.pdf'))).toMatch(/not an Excel \(XLSX\) or ZIP/)
    expect(reportProblem(file('a.zip', 51 * 1048576))).toMatch(/over 50 MB/)
  })
  it('counts only a report that passed, or one kept from the last round', () => {
    expect(missingReports(VILLAGES, { 1: green }, [])).toEqual([VILLAGES[1]])
    expect(missingReports(VILLAGES, { 1: { state: 'red' } }, [1, 2])).toEqual([VILLAGES[0]])
    expect(missingReports(VILLAGES, { 1: { state: 'sending' } }, [2])).toEqual([VILLAGES[0]])
  })
  it('gives a file to the village with the longest ID in its name', () => {
    const [short, long] = [{ id: 1, code: '12' }, { id: 2, code: '1234' }]
    expect(matchFiles([short, long], [file('SSV_1234.zip')]).matched.map(([id]) => id)).toEqual([2])
  })
})

describe('SsvUpload', () => {
  it('routes dropped files to the village code in their name and says what it could not place', () => {
    const onAdd = vi.fn()
    const { container } = render(<SsvUpload villages={VILLAGES} reports={{}} onAdd={onAdd} />)
    fireEvent.change(container.querySelector('input[multiple]'), { target: { files: [file('V2-ssv.zip'), file('other.zip')] } })
    expect(onAdd.mock.calls.map(([id, f]) => [id, f.name])).toEqual([[2, 'V2-ssv.zip']])
    expect(screen.getByText(/No village code in the name of other.zip/)).toBeInTheDocument()
  })
  it('counts the villages whose report passed', () => {
    render(<SsvUpload villages={VILLAGES} reports={{ 1: green }} kept={[2]} onAdd={() => {}} />)
    expect(screen.getByRole('status')).toHaveTextContent('2 of 2 villages')
  })
  it('says what failed, with its value and its limit', () => {
    const check = checkOf(['4G'], { '4G download, average': 3410 })
    render(<SsvUpload villages={VILLAGES} reports={{ 1: { ...green, state: 'red', check } }} onAdd={() => {}} />)
    expect(screen.getByRole('status')).toHaveTextContent('0 of 2 villages')
    expect(screen.getByText('1 of 5 failed')).toBeInTheDocument()
    expect(screen.getByText('3,410 kbps')).toBeInTheDocument()
    expect(screen.getByText('Failed, needs 5,000 kbps')).toBeInTheDocument()
  })
})

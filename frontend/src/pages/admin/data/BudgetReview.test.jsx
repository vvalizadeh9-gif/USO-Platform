import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import api from '../../../api/client'
import { budgetPreview } from '../../../test/budgetSample'
import { AdminContext } from '../kit/adminContext'
import BudgetReview from './BudgetReview'

const messages = { say: vi.fn(), fail: vi.fn() }
const file = new File(['x'], 'new.xlsx')
const show = (preview, onDone = vi.fn()) => {
  render(<AdminContext.Provider value={messages}><BudgetReview file={file} preview={preview} onDone={onDone} onCancel={vi.fn()} /></AdminContext.Provider>)
  return onDone
}
beforeEach(() => { vi.restoreAllMocks(); messages.say.mockReset() })

it('shows what changes, and brings in the file it showed', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} })
  const done = show(budgetPreview({ removed: 1 }))
  expect(screen.getByText('11 years, 130.0 T')).toBeInTheDocument()
  expect(screen.getByText(/1 row of the file in use is not in this one/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Bring it in' }))
  expect(post.mock.calls[0][0]).toBe('/budget/sources/commit')
  expect(post.mock.calls[0][1].get('digest')).toBe('d1')
  expect(done).toHaveBeenCalled()
  expect(messages.say).toHaveBeenCalledWith('Allocated budget: 11 years, 130.0 T')
})

it('does not bring in a file with wrong rows', () => {
  show(budgetPreview({ error_count: 8, errors: Array.from({ length: 8 }, (_, i) => ({ row: i + 3, column: 'Year', message: `Wrong ${i}` })) }))
  expect(screen.queryByRole('button', { name: 'Bring it in' })).toBeNull()
  expect(screen.getByText('Wrong 5')).toBeInTheDocument()
  expect(screen.queryByText('Wrong 6')).toBeNull()
  expect(screen.getByText(/And 2 more/)).toBeInTheDocument()
})

it('does not bring in the file that is already in use', () => {
  show(budgetPreview({ same_file: true }))
  expect(screen.getByRole('button', { name: 'Bring it in' })).toBeDisabled()
})

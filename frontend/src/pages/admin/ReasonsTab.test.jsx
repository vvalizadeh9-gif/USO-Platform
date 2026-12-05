// Admin › Reasons (UEP-40): the three lists, add, edit, reorder, switch off,
// the owner move that asks first, and the PM's read-only view.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import axe from 'axe-core'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reasonsAdmin, rejectionCategoriesAdmin } from '../../../e2e/workFixtures.js'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }))
vi.mock('../../api/client', () => ({ default: api }))

const auth = vi.hoisted(() => ({ user: { id: 1, full_name: 'Mina Rahimi', role: { name: 'Admin' } } }))
vi.mock('../../context/AuthContext', () => ({ useAuth: () => globalThis.withSeededAccess(auth) }))

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('../../context/ToastContext', () => ({ useToast: () => toast }))

const forgetReasons = vi.hoisted(() => vi.fn())
vi.mock('../../lib/reasons', () => ({ forgetReasons }))

const ReasonsTab = (await import('./ReasonsTab')).default

function serve(url) {
  if (url === '/admin/rejection-categories') return Promise.resolve({ data: rejectionCategoriesAdmin })
  const kind = url.replace('/admin/reasons/', '')
  return Promise.resolve({ data: reasonsAdmin[kind] })
}

async function draw() {
  const view = render(<MemoryRouter><ReasonsTab /></MemoryRouter>)
  await act(async () => {})
  return view
}

const showList = async (name) => {
  fireEvent.click(screen.getByRole('button', { name }))
  await act(async () => {})
}

beforeEach(() => {
  auth.user = { id: 1, full_name: 'Mina Rahimi', role: { name: 'Admin' } }
  api.get.mockReset().mockImplementation(serve)
  api.post.mockReset().mockResolvedValue({ data: {} })
  api.patch.mockReset().mockResolvedValue({ data: {} })
  toast.success.mockReset()
  toast.error.mockReset()
  forgetReasons.mockReset()
})

describe('Admin › Reasons', () => {
  it('lists the rejection categories with their owners and open villages', async () => {
    await draw()
    const table = screen.getByRole('table', { name: 'Rejection categories' })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(7)
    expect(rows[2]).toHaveTextContent("Contractor (the village's site contractor)")
    expect(rows[2]).toHaveTextContent('4')
  })

  it('switches between the three lists', async () => {
    await draw()
    await showList('DT send-back')
    expect(api.get).toHaveBeenLastCalledWith('/admin/reasons/dt-send-back')
    expect(screen.getByRole('table', { name: 'DT send-back' })).toHaveTextContent('Route incomplete')
    await showList('Validation return')
    const other = screen.getByRole('row', { name: /Other/ })
    expect(other).toHaveTextContent('Required')
  })

  it('adds a reason and forgets the pickers’ cache', async () => {
    await draw()
    await showList('DT send-back')
    fireEvent.click(screen.getByRole('button', { name: /Add reason/ }))
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: '  Photo blurred ' } })
    // The header's Add waits while the form is open; the form's own button saves.
    fireEvent.click(screen.getAllByRole('button', { name: 'Add reason' }).find((b) => b.closest('form')))
    await act(async () => {})
    expect(api.post).toHaveBeenCalledWith('/admin/reasons/dt-send-back', { label: 'Photo blurred' })
    expect(forgetReasons).toHaveBeenCalled()
    expect(toast.success).toHaveBeenCalledWith('Photo blurred added')
  })

  it('renames and switches off a reason', async () => {
    await draw()
    await showList('Validation return')
    const row = screen.getByRole('row', { name: /Letter missing/ })
    fireEvent.click(within(row).getByRole('button', { name: 'Edit' }))
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Letter not attached' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /Active/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await act(async () => {})
    expect(api.patch).toHaveBeenCalledWith('/admin/reasons/validation-return/6',
      { label: 'Letter not attached', needs_note: false, active: false })
  })

  it('reorders by swapping two rows’ sort', async () => {
    await draw()
    await showList('DT send-back')
    expect(screen.getByRole('button', { name: 'Move Route incomplete up' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Move Route incomplete down' }))
    await act(async () => {})
    expect(api.patch).toHaveBeenCalledWith('/admin/reasons/dt-send-back/1', { sort: 20 })
    expect(api.patch).toHaveBeenCalledWith('/admin/reasons/dt-send-back/2', { sort: 10 })
  })

  it('asks before moving a category’s open villages to a new owner', async () => {
    await draw()
    const row = screen.getAllByRole('row').find((r) => r.textContent.startsWith('↑↓Contractor'))
    fireEvent.click(within(row).getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('combobox', { name: 'Owner' }))
    fireEvent.click(screen.getByRole('option', { name: 'CPG PSO' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(api.patch).not.toHaveBeenCalled()
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('4 open villages will move to')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Move them' }))
    await act(async () => {})
    expect(api.patch).toHaveBeenCalledWith('/admin/rejection-categories/3',
      expect.objectContaining({ basket_role: 'CpgPso', confirm_move: true }))
  })

  it('is view-only for the PM', async () => {
    auth.user = { id: 2, full_name: 'Sara PM', role: { name: 'PM' } }
    await draw()
    expect(screen.getByText('View only')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Add category/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Move Parked down' })).toBeDisabled()
  })

  it('has no axe violations, with a form open', async () => {
    const RULES = {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
      rules: { 'color-contrast': { enabled: false } },
    }
    const { container } = await draw()
    const check = async () => (await axe.run(container, RULES)).violations.map((v) => v.id)
    expect(await check()).toEqual([])
    await showList('Validation return')
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0])
    expect(await check()).toEqual([])
  })
})

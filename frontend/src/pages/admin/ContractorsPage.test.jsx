// Admin › Contractors (UEP-31): names new from CPM, adding one, and the switch.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as F from '../../../e2e/workFixtures.js'

vi.mock('../../api/client', () => ({
  default: { get: vi.fn((url) => Promise.resolve({ data: url === '/admin/contractors' ? F.adminContractors : [] })), post: vi.fn(), patch: vi.fn() },
}))
vi.mock('../../context/AuthContext', () => ({ useAuth: () => globalThis.withSeededAccess({ user: { id: 7, role: { name: 'PM' } } }) }))

const api = (await import('../../api/client')).default
const ContractorsPage = (await import('./ContractorsPage')).default
const { ToastProvider } = await import('../../context/ToastContext')

async function draw() {
  render(<MemoryRouter><ToastProvider><ContractorsPage /></ToastProvider></MemoryRouter>)
  await act(async () => {})
}

beforeEach(() => vi.clearAllMocks())

const JOBS_OFF = { hc: false, dt: false, acceptance: false, plan: false }

describe('Admin › Contractors', () => {
  beforeEach(() => localStorage.setItem('uep.contractors.seen.7', '2026-11-01T00:00:00Z'))

  it('says which new CPM names are hidden, and Review opens them', async () => {
    await draw()
    expect(screen.getByText(/1 new name from the 27 Nov CPM import is hidden\./)).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Shown 7/ })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Review' }))
    expect(screen.getByRole('radio', { name: /Hidden 2/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText('CPM · new 27 Nov')).toBeInTheDocument()
    // A hidden contractor with open work is red.
    const busy = screen.getByText('رایان سازه').closest('tr')
    expect(busy.querySelector('.cad-num')).toHaveClass('is-late')
  })

  it('adds a contractor, and says when the name exists', async () => {
    api.post.mockRejectedValueOnce({ response: { status: 409 } })
    await draw()
    fireEvent.click(screen.getByRole('button', { name: /Add contractor/ }))
    const input = screen.getByRole('textbox', { name: 'Contractor name' })
    fireEvent.change(input, { target: { value: 'پارس تل' } })
    await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }) })
    expect(api.post).toHaveBeenCalledWith('/admin/contractors', { name: 'پارس تل' })
    expect(screen.getByText('A contractor with this name already exists.')).toBeInTheDocument()
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(screen.queryByRole('textbox', { name: 'Contractor name' })).toBeNull()
  })

  it('switches a contractor and offers Undo', async () => {
    const row = F.adminContractors[0]
    api.patch.mockResolvedValue({ data: { ...row, jobs: JOBS_OFF } })
    await draw()
    const sw = screen.getByRole('switch', { name: `Show ${row.name} in Drive test` })
    expect(sw).toHaveAttribute('aria-checked', 'true')
    await act(async () => { fireEvent.click(sw) })
    expect(api.patch).toHaveBeenCalledWith(`/admin/contractors/${row.id}`, { jobs: JOBS_OFF })
    expect(screen.getByRole('status')).toHaveTextContent(`${row.name} hidden from Drive test · open sites stay with them`)
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
  })
})

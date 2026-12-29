import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { changes, comparisons, waiting } from '../../../../../e2e/cpmComparisons'
import api from '../../../../api/client'
import { withSeededAccess } from '../../../../test/seededAccess'
import { AdminContext } from '../../kit/adminContext'
import WhatChanged from './WhatChanged'

const auth = vi.hoisted(() => ({ user: null }))
vi.mock('../../../../context/AuthContext', () => ({ useAuth: () => withSeededAccess({ user: auth.user }) }))

const messages = { say: vi.fn(), fail: vi.fn() }
let open
beforeEach(() => {
  vi.restoreAllMocks()
  open = waiting
  vi.spyOn(api, 'get').mockImplementation((url) => Promise.resolve({ data: url.endsWith('/change-requests') ? open : changes.filter(() => url.includes('/12/')) }))
})

async function show(role, props = {}) {
  auth.user = { id: 1, role: { name: role } }
  render(<MemoryRouter><AdminContext.Provider value={messages}><WhatChanged files={comparisons} fileId={0} province="" {...props} /></AdminContext.Provider></MemoryRouter>)
  await screen.findByRole('region', { name: 'Totals' })
}
const press = (name) => userEvent.click(screen.getByRole('button', { name }))
const rows = () => within(screen.getByRole('region', { name: 'All changes' })).getAllByRole('row').slice(1)

it('a PM decides first, on this page', async () => {
  const post = vi.spyOn(api, 'post').mockImplementation(() => { open = []; return Promise.resolve({ data: {} }) })
  await show('PM')
  await screen.findByRole('region', { name: 'To decide' })
  await press('Take all 1')
  expect(post).toHaveBeenCalledWith('/admin/cpm/change-requests/decide', { decisions: [{ id: 71, decision: 'Accepted' }] })
  await screen.findByRole('region', { name: 'All changes' })
})

it('a coordinator reads, and is never asked', async () => {
  await show('Coordinator')
  expect(screen.queryByRole('region', { name: 'To decide' })).toBeNull()
  expect(api.get.mock.calls.map(([url]) => url)).not.toContain('/admin/cpm/change-requests')
  expect(rows()).toHaveLength(6)
})

it('a number opens its rows, and its chip closes them', async () => {
  await show('Coordinator')
  await press('Removed, New Site: −1')
  expect(rows()).toHaveLength(1)
  expect(rows()[0]).toHaveTextContent('Still in UEP, not in the CPM')
  await press('Clear Removed, New Site')
  expect(rows()).toHaveLength(6)
})

it('an older file has no answers to give, and the first one nothing to compare', async () => {
  await show('PM', { fileId: 11 })
  expect(screen.queryByRole('region', { name: 'To decide' })).toBeNull()
  expect(screen.getByText(/first CPM file, so there is nothing to compare/)).toBeInTheDocument()
})

it('says so when no file came in yet', () => {
  auth.user = { id: 1, role: { name: 'PM' } }
  render(<MemoryRouter><AdminContext.Provider value={messages}><WhatChanged files={[]} province="" /></AdminContext.Provider></MemoryRouter>)
  expect(screen.getByText(/No CPM file came in yet/)).toBeInTheDocument()
})

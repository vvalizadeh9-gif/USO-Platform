import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { changes, comparisons, sites } from '../../../../../e2e/cpmComparisons'
import api from '../../../../api/client'
import { withSeededAccess } from '../../../../test/seededAccess'
import { AdminContext } from '../../kit/adminContext'
import WhatChanged from './WhatChanged'

const auth = vi.hoisted(() => ({ user: null }))
vi.mock('../../../../context/AuthContext', () => ({ useAuth: () => withSeededAccess({ user: auth.user }) }))

const messages = { say: vi.fn(), fail: vi.fn() }
let held
beforeEach(() => {
  vi.restoreAllMocks()
  held = sites
  vi.spyOn(api, 'get').mockImplementation((url) => Promise.resolve({ data: !url.includes('/12/') ? [] : url.endsWith('/sites') ? held : changes }))
})

async function show(role, region, props = {}) {
  auth.user = { id: 1, role: { name: role } }
  render(<MemoryRouter><AdminContext.Provider value={messages}><WhatChanged files={comparisons} fileId={0} province="" {...props} /></AdminContext.Provider></MemoryRouter>)
  await screen.findByRole('region', { name: region })
}
const press = (name) => userEvent.click(screen.getByRole('button', { name }))
const rows = (region) => within(screen.getByRole('region', { name: region })).getAllByRole('row').slice(1)

it('a PM answers the sites on air first, on this page', async () => {
  const post = vi.spyOn(api, 'post').mockImplementation(() => { held = sites.map((s) => (s.asks ? { ...s, answer: 'taken' } : s)); return Promise.resolve({ data: {} }) })
  await show('PM', 'On air')
  expect(rows('On air')).toHaveLength(2)
  await press('Take all 2')
  await press('Save 2 answers')
  expect(post).toHaveBeenCalledWith('/admin/cpm/comparisons/answers', { answers: [{ requests: [71, 72], take: true, retest: true }, { requests: [73], take: true, retest: false }] })
  expect(await screen.findByRole('region', { name: 'Before on air' })).toBeInTheDocument()
})

it('a removed site is brought back from its panel', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} })
  await show('PM', 'On air')
  await press(/^Tower installation/)
  await press('KR0099')
  await press('Bring it back')
  expect(post).toHaveBeenCalledWith('/admin/cpm/removed-sites/80/restore')
})

it('a coordinator reads, and is never asked', async () => {
  await show('Coordinator', 'On air')
  expect(screen.getByRole('button', { name: /^Wait for the PM/ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Take/ })).toBeNull()
  await press('KR0101')
  expect(screen.getByRole('dialog')).toHaveTextContent('If the PM takes it')
  expect(screen.queryByRole('button', { name: 'Take it' })).toBeNull()
})

it('a number opens its rows, and its chip closes them', async () => {
  await show('Coordinator', 'On air')
  await press('By type')
  expect(rows('All changes')).toHaveLength(6)
  await press(/^Removed\s?−1$/)
  expect(rows('All changes')).toHaveLength(1)
  expect(rows('All changes')[0]).toHaveTextContent('KR0099')
  await press('Clear Removed')
  expect(rows('All changes')).toHaveLength(6)
})

it('an older file has no answers to give, and the first one nothing to compare', async () => {
  await show('PM', 'All changes', { fileId: 11 })
  expect(screen.queryByRole('button', { name: 'By stage' })).toBeNull()
  expect(screen.getByText(/Nothing to compare it with yet/)).toBeInTheDocument()
})

it('says so when no file came in yet', () => {
  auth.user = { id: 1, role: { name: 'PM' } }
  render(<MemoryRouter><AdminContext.Provider value={messages}><WhatChanged files={[]} province="" /></AdminContext.Provider></MemoryRouter>)
  expect(screen.getByText(/No CPM file yet/)).toBeInTheDocument()
})

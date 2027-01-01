// Admin › User activity (UEP-124): who is quiet, one person, one day, and the
// days as the address names them.
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { feed, summary } from '../../../../e2e/userActivityFixtures'

vi.mock('../../../api/client', () => ({ default: { get: vi.fn() } }))
vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => globalThis.withSeededAccess({ user: { role: { name: 'PM' } } }),
}))
vi.mock('../../../context/ToastContext', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock('../../../components/NotificationCenter', () => ({ default: () => null }))
const api = (await import('../../../api/client')).default
const ActivityPage = (await import('./ActivityPage.jsx')).default

const ANSWERS = { '/admin/activity/summary': summary, '/admin/activity/feed': feed }
const answer = (path, { params } = {}) => Promise.resolve({ data: ANSWERS[path](`http://uep${path}?${new URLSearchParams(params)}`) })
const calls = (path) => api.get.mock.calls.filter(([p]) => p === `/admin/activity/${path}`).map(([, config]) => config.params)

function Where() {
  return <output data-testid="where">{useLocation().search}</output>
}
const where = () => screen.getByTestId('where').textContent
async function open(query = '') {
  render(<MemoryRouter initialEntries={[`/admin/activity${query}`]}><ActivityPage /><Where /></MemoryRouter>)
  await screen.findByRole('region', { name: 'Use of UEP, day by day' })
}
const names = () => [...document.querySelectorAll('.us-name')].map((el) => el.textContent)

beforeEach(() => { api.get.mockReset().mockImplementation(answer) })

it('says who did not come for 7 days, and groups everybody by role', async () => {
  await open()
  const quiet = screen.getByRole('region', { name: 'Quiet people' })
  expect(quiet).toHaveTextContent('of 24 people used UEP')
  expect(within(quiet).getAllByRole('listitem').map((li) => li.querySelector('b').textContent))
    .toEqual(['Toseh Asr', 'Alpha Tel', 'Fatemeh Nouri', 'Reza Jafari', 'Novin Rasa', 'Finance office'])
  expect(screen.getByRole('heading', { name: /^Coordinators/ })).toHaveTextContent('5 of 5 used UEP')
  expect(calls('summary')).toEqual([{ range: '30' }])
})

it('opens a person, then one day, and Escape goes back', async () => {
  const user = userEvent.setup()
  await open()
  await user.click(screen.getByRole('button', { name: 'Farid Moradi' }))
  const card = await screen.findByRole('region', { name: 'Farid Moradi' })
  expect(card).toHaveTextContent('Coordinator, last in UEP today 11:22')
  await within(card).findByText('Health check')
  expect(calls('feed')).toEqual([{ user_id: 1, from: '2026-11-03', to: '2026-12-02' }])
  await user.click(screen.getByRole('button', { name: /^Farid Moradi, Tuesday 1 Dec: \d+ actions$/ }))
  expect(where()).toBe('?who=1&day=2026-12-01')
  await waitFor(() => expect(calls('feed').at(-1)).toEqual({ user_id: 1, from: '2026-12-01', to: '2026-12-01' }))
  expect(await screen.findByText('08:12')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Tuesday 1 Dec. Show all days' }))
  expect(where()).toBe('?who=1')
  await user.keyboard('{Escape}')
  expect(where()).toBe('')
  expect(screen.getByRole('region', { name: 'Quiet people' })).toBeVisible()
})

it('narrows to one role or a name, and turns the order round', async () => {
  const user = userEvent.setup()
  await open()
  await user.click(screen.getByRole('button', { name: 'Managers' }))
  expect(names()[0]).toBe('Fatemeh Nouri')
  expect(names()).toHaveLength(5)
  await user.selectOptions(screen.getByLabelText('Order'), 'busy')
  expect(where()).toBe('?group=manager&order=busy')
  expect(names().at(-1)).toBe('Fatemeh Nouri')
  await user.type(screen.getByLabelText('Find a name'), 'leila')
  expect(names()).toEqual(['Leila Rahimi'])
})

describe('the days', () => {
  it('open the calendar on Custom, with at most 92 of them', async () => {
    const user = userEvent.setup()
    await open('?range=7')
    await user.click(screen.getByRole('button', { name: 'Custom' }))
    expect(where()).toBe('?range=custom&from=2026-11-26&to=2026-12-02')
    const calendar = await screen.findByRole('dialog', { name: 'Choose days' })
    await user.click(within(calendar).getByRole('button', { name: 'Last month' }))
    await waitFor(() => expect(calls('summary').at(-1)).toEqual({ range: 'custom', from: '2026-10-23', to: '2026-11-21' }))
  })

  it('offer a retry when they did not load', async () => {
    const user = userEvent.setup()
    api.get.mockRejectedValue(new Error('down'))
    render(<MemoryRouter><ActivityPage /></MemoryRouter>)
    const again = await screen.findByRole('button', { name: /try again/i })
    api.get.mockImplementation(answer)
    await user.click(again)
    expect(await screen.findByRole('region', { name: 'Quiet people' })).toBeVisible()
  })
})

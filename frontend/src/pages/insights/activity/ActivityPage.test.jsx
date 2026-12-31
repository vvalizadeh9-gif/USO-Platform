// Activity (UEP-78): the page shows what the server counted, a number filters
// the list and nothing else, and new work comes in only when asked for.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { feed, feedNew, summary } from '../../../../e2e/activityFixtures'
import { ToastProvider } from '../../../context/ToastContext'

vi.mock('../../../api/client', () => ({ default: { get: vi.fn() } }))
const authUser = vi.hoisted(() => ({ current: null }))
vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => globalThis.withSeededAccess({ user: authUser.current }),
}))

const api = (await import('../../../api/client')).default
const ActivityPage = (await import('./ActivityPage')).default

const ANSWERS = { summary, feed, new: feedNew }
const calls = (path) => api.get.mock.calls.filter(([p]) => p === `/kpi/daybook/${path}`).map(([, config]) => config.params)

function answer(path, { params } = {}) {
  if (!path.startsWith('/kpi/daybook/')) return Promise.resolve({ data: {} })
  const url = new URL(`http://uep${path}?${new URLSearchParams(params)}`)
  if (authUser.current.role.name === 'Contractor') url.searchParams.set('own', '1')
  const body = ANSWERS[path.split('/').pop()]
  return Promise.resolve({ data: body ? body(url) : new Blob(['x']), headers: {} })
}

function Where() {
  const { search } = useLocation()
  return <output data-testid="where">{decodeURIComponent(search).replaceAll('+', ' ')}</output>
}
const where = () => screen.getByTestId('where').textContent

async function open(query = '', role = 'PM') {
  authUser.current = { role: { name: role }, full_name: 'Pat Person' }
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={[`/reports/activity${query}`]}><ActivityPage /><Where /></MemoryRouter>
    </ToastProvider>,
  )
  await screen.findByTestId('total-dt')
  if (/type=|contractor=/.test(query)) await waitFor(() => expect(list()).not.toHaveTextContent('Loading'))
}
const list = () => screen.getByRole('region', { name: 'Activity list' })
const button = (name) => screen.getByRole('button', { name })
const names = () => screen.getAllByRole('rowheader').map((cell) => cell.textContent)

beforeEach(() => { api.get.mockReset().mockImplementation(answer) })
afterEach(() => vi.useRealTimers())

describe('the period', () => {
  it('changes in the address, stays on the date shown, and never passes today', async () => {
    const user = userEvent.setup()
    await open('?from=2026-11-27')
    expect(screen.getByText('Friday is the weekend.')).toBeVisible()
    await user.click(button('Month'))
    expect(where()).toBe('?period=month&from=2026-11-27')
    await screen.findByText('Azar 1405')
    expect(button('Next month')).toBeDisabled()
    await user.click(button('Previous month'))
    expect(where()).toBe('?period=month&from=2026-10-23')
  })

  it('goes back to today', async () => {
    const user = userEvent.setup()
    await open('?from=2026-11-27')
    await user.click(button('Back to today'))
    expect(where()).toBe('')
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Back to today' })).toBeNull())
  })
})

describe('the table', () => {
  it('lists everyone, most drive tests first, and sorts by any title', async () => {
    const user = userEvent.setup()
    await open()
    expect(names()).toEqual(['Kavir Towers', 'Zagros Netco', 'Pishro Fan', 'Arvand Tel', 'No contractor'])
    await user.click(within(screen.getByRole('table')).getByRole('button', { name: 'Contractor' }))
    expect(names()).toEqual(['Arvand Tel', 'Kavir Towers', 'Pishro Fan', 'Zagros Netco', 'No contractor'])
  })

  it('groups again, and drops a filter of the old grouping', async () => {
    const user = userEvent.setup()
    await open('?contractor=Kavir Towers')
    await user.click(button('Coordinator'))
    expect(where()).toBe('?lens=coordinator')
    await waitFor(() => expect(names()).toContain('Farid'))
  })
})

describe('a number', () => {
  it('opens the list of it; the same one, the chip and Escape clear it', async () => {
    const user = userEvent.setup()
    await open()
    const ict = () => button(/^Kavir Towers, ICT approved/)
    await user.click(ict())
    expect(where()).toBe('?type=ict&contractor=Kavir Towers')
    await waitFor(() => expect(calls('feed').at(-1)).toEqual({ period: 'day', type: 'ict', contractor: 'Kavir Towers' }))
    expect(calls('summary')).toHaveLength(1)
    expect(ict()).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(within(list()).getAllByRole('listitem').length).toBeGreaterThan(0))
    await user.click(ict())
    expect(where()).toBe('')
    // The list opens with a number, and closes with it.
    expect(screen.queryByRole('region', { name: 'Activity list' })).toBeNull()

    await user.click(screen.getByTestId('total-filed'))
    await user.click(button('Filed. Show everything'))
    expect(where()).toBe('')
    await user.click(screen.getByTestId('total-filed'))
    await user.keyboard('{Escape}')
    expect(where()).toBe('')
  })
})

describe('the list', () => {
  it('counts new work every minute, and brings it in with the cards on a click', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await open('?period=week&type=dt')
    expect(screen.queryByText(/new, show/)).toBeNull()
    await act(() => vi.advanceTimersByTimeAsync(60_000))
    expect(calls('feed/new')).toEqual([{ period: 'week', type: 'dt', since: expect.any(String) }])
    expect(calls('feed')).toHaveLength(1)
    fireEvent.click(await screen.findByRole('button', { name: '2 new, show' }))
    await waitFor(() => expect(calls('feed')).toHaveLength(2))
    expect(calls('summary')).toHaveLength(2)
    expect(screen.queryByText(/new, show/)).toBeNull()
  })

  it('does not look for new work in a past period', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await open('?from=2026-11-27&type=dt')
    await act(() => vi.advanceTimersByTimeAsync(120_000))
    expect(calls('feed/new')).toHaveLength(0)
  })

  it('shows more, and opens a filing in place', async () => {
    const user = userEvent.setup()
    await open('?type=ict')
    await user.click(button('Show more'))
    await waitFor(() => expect(within(list()).getAllByRole('listitem')).toHaveLength(60))
    await user.click(within(list()).getAllByRole('button', { name: /18 villages/ })[0])
    expect(within(list()).getByText('Letter 1405/2300')).toBeVisible()
    expect(within(list()).getByRole('link', { name: '2310000' })).toHaveAttribute('href', expect.stringContaining('500'))
  })

  it('says when it did not load, and tries again', async () => {
    const user = userEvent.setup()
    api.get.mockImplementation((path, config) => (path.endsWith('/feed') ? Promise.reject(new Error('down')) : answer(path, config)))
    await open('?type=dt')
    await screen.findByText(/The list did not load/)
    api.get.mockImplementation(answer)
    await user.click(button('Try again'))
    expect(await within(list()).findAllByRole('listitem')).toHaveLength(30)
  })
})

it('offers a retry when the page did not load', async () => {
  const user = userEvent.setup()
  api.get.mockRejectedValue(new Error('down'))
  authUser.current = { role: { name: 'PM' } }
  render(<ToastProvider><MemoryRouter><ActivityPage /></MemoryRouter></ToastProvider>)
  const retry = await screen.findByRole('button', { name: /try again/i })
  api.get.mockImplementation(answer)
  await user.click(retry)
  expect(await screen.findByTestId('total-dt')).toBeVisible()
})

it('exports the page, and the list as it is filtered', async () => {
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
  const user = userEvent.setup()
  await open('?period=week&type=dt')
  await user.click(button('Export this list'))
  await waitFor(() => expect(calls('feed.xlsx')).toEqual([{ period: 'week', type: 'dt' }]))
})

it('gives a contractor its own provinces, and no grouping', async () => {
  await open('', 'Contractor')
  expect(screen.getByRole('heading', { name: 'Your provinces' })).toBeVisible()
  expect(screen.queryByRole('group', { name: 'Group by' })).toBeNull()
  expect(calls('summary')[0]).toEqual({ period: 'day', lens: 'province' })
})

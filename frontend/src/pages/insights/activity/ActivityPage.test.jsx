// Activity (UEP-78, UEP-124): what each one did, as the server counted it. A
// number filters the list and nothing else, and new work comes in only when
// asked for.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { feed, feedNew, table } from '../../../../e2e/activityFixtures'
import { ToastProvider } from '../../../context/ToastContext'

vi.mock('../../../api/client', () => ({ default: { get: vi.fn() } }))
const authUser = vi.hoisted(() => ({ current: null }))
vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => globalThis.withSeededAccess({ user: authUser.current }),
}))

const api = (await import('../../../api/client')).default
const ActivityPage = (await import('./ActivityPage')).default

const ANSWERS = { table, feed, new: feedNew }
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
  await screen.findByRole('region', { name: role === 'Contractor' ? 'Your provinces' : 'What each one did' })
  await waitFor(() => expect(list()).not.toHaveTextContent('Loading'))
}
const list = () => screen.getByRole('region', { name: 'What they did' })
const button = (name) => screen.getByRole('button', { name })
const names = () => [...document.querySelectorAll('.mo-name b')].map((el) => el.textContent)

beforeEach(() => { api.get.mockReset().mockImplementation(answer) })
afterEach(() => vi.useRealTimers())

describe('the period', () => {
  it('changes in the address, stays on the days shown, and never passes today', async () => {
    const user = userEvent.setup()
    await open('?period=day&from=2026-11-27')
    await user.click(button('Month'))
    expect(where()).toBe('?period=month&from=2026-11-27')
    await screen.findByText('Azar 1405')
    expect(button('After')).toBeDisabled()
    await user.click(button('Before'))
    expect(where()).toBe('?period=month&from=2026-10-23')
  })

  it('takes any days from the calendar', async () => {
    const user = userEvent.setup()
    await open()
    await user.click(button('Custom'))
    expect(where()).toBe('?period=custom&from=2026-11-19&to=2026-12-02')
    const calendar = await screen.findByRole('dialog', { name: 'Choose days' })
    await user.click(within(calendar).getByRole('button', { name: '8 Azar, 29 Nov' }))
    await user.click(within(calendar).getByRole('button', { name: '4 Azar, 25 Nov' }))
    await user.click(within(calendar).getByRole('button', { name: 'Show' }))
    expect(where()).toBe('?period=custom&from=2026-11-25&to=2026-11-29')
    await waitFor(() => expect(calls('table').at(-1)).toEqual({ period: 'custom', from: '2026-11-25', to: '2026-11-29', lens: 'contractor' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('the table', () => {
  it('lists everyone, the most work first, and finds a name', async () => {
    const user = userEvent.setup()
    await open()
    expect(names()).toEqual(['Kavir Towers', 'Zagros Netco', 'Pishro Fan', 'Arvand Tel', 'No contractor'])
    await user.type(screen.getByLabelText('Find a name'), 'zag')
    expect(names()).toEqual(['Zagros Netco'])
  })

  it('shows somebody else, and drops a filter of before', async () => {
    const user = userEvent.setup()
    await open('?contractor=Kavir Towers')
    await user.selectOptions(screen.getByLabelText('Show'), 'rm')
    expect(where()).toBe('?lens=rm')
    await waitFor(() => expect(names()).toContain('Alireza Hosseini'))
  })

  it('has the steps of one kind of work on its tab', async () => {
    const user = userEvent.setup()
    await open()
    await user.click(button('ICT'))
    expect(where()).toBe('?tab=ict')
    expect(await screen.findByRole('button', { name: /^Filed at ICT/ })).toBeVisible()
    expect(calls('table').at(-1)).toEqual({ period: 'last7', work: 'ict', lens: 'contractor' })
  })

  it('never says what waits', async () => {
    await open()
    expect(document.body.textContent).not.toMatch(/pending|waiting|overdue|late\b/i)
  })
})

describe('a number', () => {
  it('filters the list only; the same one, the chip and Escape clear it', async () => {
    const user = userEvent.setup()
    await open()
    const ict = () => button(/^Kavir Towers, ICT approved:/)
    await user.click(ict())
    expect(where()).toBe('?step=ict&contractor=Kavir Towers')
    await waitFor(() => expect(calls('feed').at(-1)).toEqual({ period: 'last7', step: 'ict', contractor: 'Kavir Towers' }))
    expect(calls('table')).toHaveLength(1)
    expect(ict()).toHaveAttribute('aria-pressed', 'true')
    await user.click(ict())
    expect(where()).toBe('')

    const filed = () => button(/^Filed\s*[\d,]+$/)
    await user.click(filed())
    await user.click(button('Filed. Show everything'))
    expect(where()).toBe('')
    await user.click(filed())
    await user.keyboard('{Escape}')
    expect(where()).toBe('')
  })
})

describe('the list', () => {
  it('counts new work every minute, and brings it in with the cards on a click', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await open()
    expect(screen.queryByText(/new, show/)).toBeNull()
    await act(() => vi.advanceTimersByTimeAsync(60_000))
    expect(calls('feed/new')).toEqual([{ period: 'last7', since: expect.any(String) }])
    expect(calls('feed')).toHaveLength(1)
    fireEvent.click(await screen.findByRole('button', { name: '2 new, show' }))
    await waitFor(() => expect(calls('feed')).toHaveLength(2))
    expect(calls('table')).toHaveLength(2)
    expect(screen.queryByText(/new, show/)).toBeNull()
  })

  it('does not look for new work in a past period', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await open('?period=day&from=2026-11-27')
    await act(() => vi.advanceTimersByTimeAsync(120_000))
    expect(calls('feed/new')).toHaveLength(0)
  })

  it('shows more, and opens a filing in place', async () => {
    const user = userEvent.setup()
    await open()
    await user.click(button('Show more'))
    await waitFor(() => expect(within(list()).getAllByRole('listitem')).toHaveLength(48))
    await user.click(within(list()).getAllByRole('button', { name: /18 villages/ })[0])
    expect(within(list()).getByText(/^Letter 1405\/2300/)).toBeVisible()
    expect(within(list()).getByRole('link', { name: '2310000' })).toHaveAttribute('href', expect.stringContaining('500'))
  })

  it('says when it did not load, and tries again', async () => {
    const user = userEvent.setup()
    api.get.mockImplementation((path, config) => (path.endsWith('/feed') ? Promise.reject(new Error('down')) : answer(path, config)))
    await open()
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
  expect(await screen.findByRole('region', { name: 'What each one did' })).toBeVisible()
})

it('exports the page, and the list as it is filtered', async () => {
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
  const user = userEvent.setup()
  await open('?tab=dt')
  await user.click(button('Export this list'))
  await waitFor(() => expect(calls('feed.xlsx')).toEqual([{ period: 'last7', work: 'dt' }]))
})

it('gives a contractor its own provinces, and no grouping', async () => {
  await open('', 'Contractor')
  expect(screen.queryByLabelText('Show')).toBeNull()
  expect(calls('table')[0]).toEqual({ period: 'last7', lens: 'province' })
})

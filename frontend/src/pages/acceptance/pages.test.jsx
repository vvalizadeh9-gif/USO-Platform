// The Acceptance pages on the fixture server (UEP-82): the actions per role,
// required comments, errors, undo, and the empty, loading and failed states.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AcceptanceServer } from '../../../e2e/acceptanceFixtures.js'

const state = vi.hoisted(() => ({ server: null, user: null, fail: null }))

function reply(method, path, { params, body } = {}) {
  const failure = state.fail?.(method, path)
  if (failure) return failure
  const url = new URL(`http://x/api/v1${path}`)
  for (const [key, value] of Object.entries(params ?? {})) if (value !== undefined) url.searchParams.set(key, value)
  return Promise.resolve({ data: state.server.answer(method, url.href, () => body, state.user)?.body ?? [] })
}
vi.mock('../../api/client', () => ({
  default: { get: (path, options) => reply('GET', path, options), post: (path, body) => reply('POST', path, { body }) },
}))
vi.mock('../../context/AuthContext', () => ({ useAuth: () => globalThis.withSeededAccess({ user: state.user, logout: vi.fn() }) }))

const ResultsPage = (await import('./ResultsPage')).default
const BasketPage = (await import('./BasketPage')).default
const ValidationPage = (await import('./ValidationPage')).default
const { ToastProvider } = await import('../../context/ToastContext')

const as = (role) => { state.user = { id: 1, full_name: 'Sina Karimi', role: { name: role } } }
const flush = () => act(async () => { await Promise.resolve() })
async function open(page, path = '/') {
  const view = render(<ToastProvider><MemoryRouter initialEntries={[path]}>{page}</MemoryRouter></ToastProvider>)
  await flush()
  await flush()
  return view
}
const form = () => within([...document.querySelectorAll('.wk-work > .wk-card')].at(-1))
const press = async (button) => { fireEvent.click(button); await flush() }
const type = (label, value) => fireEvent.change(form().getByLabelText(label), { target: { value } })
const tabs = () => form().queryAllByRole('button').map((b) => b.textContent)
  .filter((name) => ['Reason and owner', 'Recover', 'New letter'].includes(name))

beforeEach(() => {
  state.server = new AcceptanceServer()
  state.fail = null
  as('PM')
})
afterEach(() => vi.useRealTimers())

// Village 101 is rejected in the fixture.
const REJECTED = '/?village=101'

describe('ICT results', () => {
  it('gives the PM three actions on a rejected village and the contractor two', async () => {
    const { unmount } = await open(<ResultsPage authority="ICT" />, REJECTED)
    expect(tabs()).toEqual(['Reason and owner', 'Recover', 'New letter'])
    unmount()
    as('Contractor')
    const mine = state.server.cases.ICT.find((c) => c.state === 'rejected' && c.owner === 'Contractor' && c.contractor.id === 1)
    await open(<ResultsPage authority="ICT" />, `/?village=${mine.village_id}`)
    expect(tabs()).toEqual(['Recover', 'New letter'])
  })

  it('shows a reader the village without a form', async () => {
    as('Viewer')
    await open(<ResultsPage authority="ICT" />, REJECTED)
    expect(screen.queryByLabelText('Comment')).toBeNull()
  })

  it('does not send a rejection until everything is there', async () => {
    await open(<ResultsPage authority="ICT" />, '/?village=100')
    await press(form().getByRole('button', { name: '4G rejected' }))
    await press(form().getByRole('button', { name: 'Submit and next' }))
    expect(form().getByText('Pick a reason.')).toBeInTheDocument()
    expect(form().getByText('Fix 4 things to save')).toBeInTheDocument()
    expect(state.server.sent).toEqual([])
  })

  it('keeps what was typed when the server refuses it', async () => {
    await open(<ResultsPage authority="ICT" />, '/?village=100')
    state.fail = (method) => method === 'POST' && Promise.reject(Object.assign(new Error('422'), {
      response: { status: 422, data: { detail: { errors: [{ field: 'comment', message: 'Too short.' }] } } },
    }))
    type('Comment', 'Hi')
    await press(form().getByRole('button', { name: 'Save comment' }))
    expect(form().getAllByText('Too short.').length).toBeGreaterThan(0)
    expect(form().getByLabelText('Comment')).toHaveValue('Hi')
  })

  it('offers all villages again when a search finds none', async () => {
    await open(<ResultsPage authority="ICT" />, '/?q=nowhere')
    expect(screen.getByText('No village matches')).toBeInTheDocument()
    await press(screen.getByRole('button', { name: 'Show all' }))
    await act(() => new Promise((resolve) => { setTimeout(resolve, 400) }))
    expect(screen.queryByText('No village matches')).toBeNull()
  })

  it('draws the page while it loads, and offers another try when that fails', async () => {
    state.fail = () => new Promise(() => {})
    const { unmount } = await open(<ResultsPage authority="ICT" />)
    expect(screen.getByRole('status')).toHaveTextContent('Loading the page')
    unmount()
    state.fail = (_method, path) => path === '/acceptance/inbox' && Promise.reject(new Error('offline'))
    await open(<ResultsPage authority="ICT" />)
    state.fail = null
    await press(screen.getByRole('button', { name: /again/i }))
    await flush()
    expect(screen.getByRole('table', { name: 'Villages' })).toBeInTheDocument()
  })
})

describe('My basket', () => {
  it('only recovers, and wants to know what was fixed', async () => {
    as('CpgRolloutPM')
    await open(<BasketPage />)
    expect(form().queryByRole('button', { name: 'New letter' })).toBeNull()
    await press(form().getByRole('button', { name: 'Recovered' }))
    expect(form().getAllByText('Write what was fixed.').length).toBeGreaterThan(0)
    type('Comment', 'Power is back')
    await press(form().getByRole('button', { name: 'Recovered' }))
    expect(state.server.sent.at(-1).body).toMatchObject({ choice: 'waiting', comment: 'Power is back' })
  })

  it('says when there is nothing to do', async () => {
    as('CpgRolloutPM')
    state.server.cases.ICT = []
    await open(<BasketPage />)
    expect(screen.getByText('Nothing to do')).toBeInTheDocument()
  })
})

describe('ICT validation', () => {
  const approve = () => screen.getAllByRole('button', { name: /^Approve \d/ })[0]

  it('takes a decision back before it is sent', async () => {
    await open(<ValidationPage authority="ICT" />)
    vi.useFakeTimers()
    fireEvent.click(approve())
    act(() => vi.advanceTimersByTime(1000))
    fireEvent.click(screen.getByRole('button', { name: /Undo/ }))
    await act(async () => { await vi.advanceTimersByTimeAsync(10000) })
    expect(state.server.sent).toEqual([])
  })

  it('shows the letters and decides nothing at See', async () => {
    state.user = { ...state.user, access: { features: { ict_validation: 'view' } } }
    await open(<ValidationPage authority="ICT" />)
    expect(screen.getAllByRole('listitem').length).toBeGreaterThan(0)
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.queryByRole('button', { name: /^(Approve|Confirm|Return|Send back)/ })).toBeNull()
  })

  it('sends it when the time to undo is over', async () => {
    await open(<ValidationPage authority="ICT" />)
    vi.useFakeTimers()
    fireEvent.click(approve())
    await act(async () => { await vi.advanceTimersByTimeAsync(10000) })
    expect(state.server.sent).toHaveLength(1)
    expect(state.server.sent[0].body).toMatchObject({ decision: 'approve' })
  })
})

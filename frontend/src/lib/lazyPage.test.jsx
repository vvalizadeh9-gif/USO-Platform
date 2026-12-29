import { Suspense } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api/client', () => ({ default: { post: vi.fn(() => Promise.resolve()) } }))
vi.mock('../components/insights-kit/FramedMessage', () => ({ default: ({ heading, foot }) => <main><h2>{heading}</h2>{foot}</main> }))

const GONE = new TypeError('Failed to fetch dynamically imported module: /assets/Old.js')
const SLOW = { timeout: 10_000 }
const reload = vi.fn()

/** A freshly opened tab: this module's memory is gone, sessionStorage stays. */
async function openTab(error) {
  vi.resetModules()
  const { lazyPage } = await import('./lazyPage')
  const { default: ErrorBoundary } = await import('../components/ErrorBoundary')
  const Page = lazyPage(() => Promise.reject(error))
  return render(
    <ErrorBoundary level="page">
      <Suspense fallback={<p>Loading</p>}><Page /></Suspense>
    </ErrorBoundary>,
  )
}

// Each tab loads its modules afresh, which is slow on a busy machine.
describe('lazyPage', { timeout: 20_000 }, () => {
  beforeEach(() => {
    sessionStorage.clear()
    reload.mockClear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('location', { ...window.location, reload })
  })

  it('reloads once, keeping the loading state up', async () => {
    await openTab(GONE)
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1), SLOW)
    expect(screen.getByText('Loading')).toBeInTheDocument()
  })

  it('never loops: a second failure says a new version is ready', async () => {
    const first = await openTab(GONE)
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1), SLOW)
    first.unmount()
    await openTab(GONE)
    expect(await screen.findByText('A new version of UEP is ready', {}, SLOW)).toBeInTheDocument()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload when it cannot remember having done so', async () => {
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied') })
    await openTab(GONE)
    expect(await screen.findByText('A new version of UEP is ready', {}, SLOW)).toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()
    set.mockRestore()
  })

  it('throws any other error unchanged', async () => {
    await openTab(new TypeError('Cannot read properties of undefined'))
    expect(await screen.findByText('This page could not be loaded', {}, SLOW)).toBeInTheDocument()
    expect(screen.getByText(/UEP-[0-9A-F]{6}/)).toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()
  })
})

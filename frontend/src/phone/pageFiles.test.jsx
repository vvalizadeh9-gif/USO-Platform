import { Suspense } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchPages, phonePage } from './pageFiles'

vi.mock('./PageMissing', () => ({ default: ({ onLoadAgain }) => <button type="button" onClick={onLoadAgain}>Try again</button> }))
const GONE = new TypeError('Failed to fetch dynamically imported module: /assets/Map.js')
const page = { default: () => <h1>Map</h1> }

afterEach(() => vi.unstubAllGlobals())

describe('a page whose file did not come', () => {
  it('without a connection says so, and asks again without a reload', async () => {
    const reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload })
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('no network')))
    const Page = phonePage(vi.fn().mockRejectedValueOnce(GONE).mockResolvedValue(page))
    render(<Suspense fallback="Loading"><Page /></Suspense>)
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Map' })).toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()
  })

  it('takes the new version when the server is there', async () => {
    const reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
    const Page = phonePage(() => Promise.reject(GONE))
    render(<Suspense fallback="Loading"><Page /></Suspense>)
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
  })
})

it('fetches every page ahead, and a failure is quiet', async () => {
  const good = vi.fn().mockResolvedValue(page), bad = vi.fn().mockRejectedValue(GONE)
  phonePage(good)
  phonePage(bad)
  fetchPages()
  expect(good).toHaveBeenCalledTimes(1)
  expect(bad).toHaveBeenCalledTimes(1)
})

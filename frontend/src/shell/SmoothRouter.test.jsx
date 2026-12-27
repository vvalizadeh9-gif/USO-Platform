import { act, render, screen } from '@testing-library/react'
import { Link, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SmoothRouter from './SmoothRouter'

function Pages() {
  return (
    <SmoothRouter>
      <Link to="/next">Next</Link>
      <Link to="/next?tab=2">Tab</Link>
      <main>
        <Routes>
          <Route path="/" element={<p>First page</p>} />
          <Route path="/next" element={<p>Next page</p>} />
        </Routes>
      </main>
    </SmoothRouter>
  )
}

const click = async (name) => {
  await act(async () => { screen.getByRole('link', { name }).click() })
}

describe('SmoothRouter', () => {
  const turn = vi.fn((update) => ({ ready: Promise.resolve(), finished: Promise.resolve(update()) }))

  beforeEach(() => {
    window.history.replaceState(null, '', '/')
    document.startViewTransition = turn
    turn.mockClear()
  })
  afterEach(() => {
    delete document.startViewTransition
    delete document.documentElement.dataset.uepMotion
  })

  it('changes the page inside a view transition, and only for a new page', async () => {
    render(<Pages />)
    await click('Next')
    expect(await screen.findByText('Next page')).toBeInTheDocument()
    expect(turn).toHaveBeenCalledTimes(1)
    await click('Tab')
    expect(window.location.search).toBe('?tab=2')
    expect(turn).toHaveBeenCalledTimes(1)
  })

  it('changes the page plainly for a person who asked for less motion', async () => {
    document.documentElement.dataset.uepMotion = 'reduce'
    render(<Pages />)
    await click('Next')
    expect(screen.getByText('Next page')).toBeInTheDocument()
    expect(turn).not.toHaveBeenCalled()
  })

  it('follows the browser’s Back button', async () => {
    render(<Pages />)
    await click('Next')
    await act(async () => {
      window.history.back()
      await new Promise((resolve) => { window.addEventListener('popstate', resolve, { once: true }) })
    })
    expect(await screen.findByText('First page')).toBeInTheDocument()
  })
})

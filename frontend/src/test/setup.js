// Shared test setup.
//
// jest-dom adds the assertions that read like the thing being asserted --
// toBeInTheDocument, toHaveTextContent -- so a failure says what was wrong
// with the page rather than what was wrong with a DOM node.
import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'
import { clearReadCache } from '../lib/readMemory'

// Unmount between tests. Without this, a component from an earlier test is
// still in the document and queries match the wrong one -- which produces
// failures that look like bugs in the component under test.
afterEach(() => {
  cleanup()
  localStorage.clear()
  clearReadCache()
})

// jsdom answers matchMedia as a screen with motion on, and the Drive Test dashboard asks it
// whether the viewer prefers reduced motion. Answering "yes" does two things:
// counters and bars render at their final values on first paint, so a test can
// assert on a figure without waiting out an animation; and the reduced-motion
// path -- the one that has to be right for anyone who has asked their system
// for less movement -- is the path the suite actually exercises.
window.matchMedia = (query) => ({
  matches: query.includes('prefers-reduced-motion'),
  media: query,
  onchange: null,
  addListener: () => {},
  removeListener: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => false,
})

// jsdom hides a popover, as a browser does, but has no showPopover to show it.
HTMLElement.prototype.showPopover ??= function show() { this.style.display = 'block' }

// jsdom has no canvas: getContext exists but logs "Not implemented" and
// returns null. The Acceptance charts measure their axis labels with a 2D
// context and fall back to an estimate when there is none, so answer null
// quietly -- the same answer, without the noise in every run.
HTMLCanvasElement.prototype.getContext = () => null

// UEP-25: the app reads what a person may use from user.access (GET /me/access).
// Tests mock the signed-in user by role name; each mocked useAuth passes its
// value through this, which adds the access that role has on day one.
import { withSeededAccess } from './seededAccess'

globalThis.withSeededAccess = withSeededAccess

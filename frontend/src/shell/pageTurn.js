/**
 * The change from one page to the next, on a computer.
 *
 * The page that is there stays on screen until the next one is drawn with its
 * numbers, then fades away over it, and the side bar slides instead of
 * jumping. It is the browser's View Transitions; where the browser has none,
 * or the person asked for less motion, pages change as before.
 */
import { isPhone } from '../phone/phoneOs'
import { reducedMotion } from '../lib/motionPreference'

/** How long the old page may stay while the next one gets ready. */
export const HOLD_MS = 320
const LOOK_EVERY_MS = 16
const BUSY = 'main .spinner, main [class*="bones"], main [class*="skeleton"]'

const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })

export function canTurn(from, to, doc = document) {
  return from !== to
    && typeof doc.startViewTransition === 'function'
    && !reducedMotion(doc)
    && !isPhone()
}

/** Waits for the figures of the new page, but never past `until`. */
async function settle(doc, until) {
  while (doc.querySelector(BUSY) && performance.now() < until) await pause(LOOK_EVERY_MS)
}

/** The turn is the page's entrance: its own one-off entrance does not play
 * after it. What repeats (a spinner, the arcs on a band) goes on. */
function finishEntrances(doc) {
  const main = doc.querySelector('main')
  main?.getAnimations?.({ subtree: true })
    .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime))
    .forEach((animation) => animation.finish())
}

/**
 * Runs `draw` inside a view transition. `draw` must resolve when the new page
 * is in the document.
 * @param {() => Promise<void>} draw
 */
export function turnPage(draw, doc = document) {
  const root = doc.documentElement
  root.dataset.uepTurning = ''
  const until = performance.now() + HOLD_MS
  const turn = doc.startViewTransition(async () => {
    await Promise.race([draw(), pause(HOLD_MS)])
    await settle(doc, until)
    finishEntrances(doc)
  })
  // A turn skipped by the next one is not an error: the page is already drawn.
  turn.ready?.catch(() => {})
  turn.finished.catch(() => {}).finally(() => { delete root.dataset.uepTurning })
}

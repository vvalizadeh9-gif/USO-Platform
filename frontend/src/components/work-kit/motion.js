// The one way the work pages move something (UEP-82): the system's ease, off
// under reduced motion and where the browser has no Web Animations.
import { reducedMotion } from '../../lib/motionPreference'

const EASE = 'cubic-bezier(.2, .8, .2, 1)'

/** @param {Element | null} el @param {Keyframe[]} frames @param {number} ms */
export function move(el, frames, ms = 300, more = {}) {
  if (!el?.animate || reducedMotion()) return null
  return el.animate(frames, { duration: ms, easing: EASE, ...more })
}

/** From 12px away to its place, in the direction the person moved. */
export const slideIn = (el, { x = 0, y = 0 }, ms = 280) => move(el, [
  { opacity: 0, transform: `translate(${x}px, ${y}px)` }, { opacity: 1, transform: 'none' },
], ms)

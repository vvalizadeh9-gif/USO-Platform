// Motion for the Insights pages (UEP-48): calm, and off for anyone who has
// asked their system for less movement.

export function reducedMotion() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

/** Ease-out cubic: fast at first, settling gently. */
export const easeOut = (t) => 1 - (1 - t) ** 3

// The colours of the phone's bars: the tokens of Insights (styles/uep-tokens.css).
export const TONE = Object.freeze({
  ink: 'var(--uep-hm-ink)', good: 'var(--uep-hm-good)', bad: 'var(--uep-hm-late)', badPale: 'var(--uep-ik-bad-pale)',
  wait: 'var(--uep-ik-wait)', none: 'var(--uep-ik-none)', air: 'var(--uep-ik-air)', airPale: 'var(--uep-ik-air-pale)',
  start: 'var(--uep-ik-start)', yellow: 'var(--uep-hm-yellow)', open: 'var(--uep-pn-open)', rest: 'var(--uep-ik-rest)',
})

/** The kit's marks (components/insights-kit) as colours. */
export const MARK_TONE = Object.freeze({
  tested: TONE.air, accepted: TONE.good, remaining: TONE.ink, waiting: TONE.wait, rejected: TONE.bad, notFiled: TONE.none,
})

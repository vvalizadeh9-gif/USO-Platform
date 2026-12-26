// The colours of the curve, read from their tokens: a canvas cannot use var().
const NAMES = {
  areaFrom: 'area-from', areaTo: 'area-to', open: 'open', goal: 'goal',
  lineFrom: 'line-from', lineTo: 'line-to', lineOpen: 'line-open', lineGoal: 'line-goal',
  approvedFrom: 'approved-from', approvedTo: 'approved-to',
  glow: 'glow', clear: 'clear', shine: 'shine', dim: 'dim', split: 'split',
}

export function readColours() {
  const css = getComputedStyle(document.documentElement)
  return Object.fromEntries(Object.entries(NAMES).map(([key, name]) => [key, css.getPropertyValue(`--uep-rt-${name}`).trim() || 'transparent']))
}

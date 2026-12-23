export const fmtCount = (n) => Math.round(n || 0).toLocaleString('en-US')

/** "+12", "−4" (a real minus) or "0". */
export const fmtSigned = (n) => (n ? `${n > 0 ? '+' : '−'}${fmtCount(Math.abs(n))}` : '0')

/** Counts come in sites and villages, side by side. */
export const otherUnit = (unit) => (unit === 'villages' ? 'sites' : 'villages')
export const unitWord = (n, unit) => (n === 1 ? unit.slice(0, -1) : unit)
export const amount = (count, unit) => `${fmtCount(count[unit])} ${unitWord(count[unit], unit)}`

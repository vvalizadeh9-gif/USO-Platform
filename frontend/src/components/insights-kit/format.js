export const fmtCount = (n) => Math.round(n || 0).toLocaleString('en-US')

/** "+12", "−4" (a real minus) or "0". */
export const fmtSigned = (n) => (n ? `${n > 0 ? '+' : '−'}${fmtCount(Math.abs(n))}` : '0')

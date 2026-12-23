/** What the server accepts (services/monthly_plan.MAX_COMMITTED_COUNT). */
export const MAX_COMMITTED = 10000

/** The typed number, or null for "nothing typed", or undefined if it is not one. */
export function parseCount(text) {
  const raw = (text ?? '').trim()
  if (raw === '') return null
  if (!/^\d+$/.test(raw)) return undefined
  const value = Number(raw)
  return value > MAX_COMMITTED ? undefined : value
}

/** A fresh id for one save, so a retried request is applied once. */
export function newRequestId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  return `r-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

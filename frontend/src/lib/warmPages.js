/** Home comes first: the files of other pages wait until it has settled. */
const SETTLED_MS = 1500

/**
 * Fetch page files ahead, one after the other and only while the browser is
 * idle, so opening one is not a wait (UEP-130). A file that fails is fetched
 * again when the page is opened. Nothing on a connection that saves data.
 *
 * @param {(() => Promise<unknown>)[]} loaders
 * @returns {() => void}  Stops what has not started.
 */
export function warmPages(loaders) {
  if (!globalThis.requestIdleCallback || navigator.connection?.saveData) return () => {}
  let stopped = false
  const next = async (i) => {
    if (stopped || i >= loaders.length) return
    await loaders[i]().catch(() => {})
    requestIdleCallback(() => next(i + 1))
  }
  const timer = setTimeout(() => requestIdleCallback(() => next(0)), SETTLED_MS)
  return () => { stopped = true; clearTimeout(timer) }
}

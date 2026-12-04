import { lazy } from 'react'

// After a deploy, a tab opened before it still asks for page files that no
// longer exist. Reloading picks up the new version, so a failed page file
// reloads the tab -- once per build, so it can never loop (UEP-37).

const CHUNK_ERRORS = [
  'failed to fetch dynamically imported module', // Chrome, Edge
  'importing a module script failed', // Safari
  'error loading dynamically imported module', // Firefox
  'unable to preload css', // Vite, the page's stylesheet
]

// This module's own address carries the build's hash, so each build has its
// own key: a later deploy may reload again, the same build may not.
const RELOADED_KEY = `uep.chunk-reload:${import.meta.url}`

let reloading = false

export function isChunkLoadError(error) {
  const message = String(error?.message ?? '').toLowerCase()
  return CHUNK_ERRORS.some((text) => message.includes(text))
}

/** Reload the tab if this build has not done so yet. True while a reload is
 * on its way; false when it was already used (or cannot be remembered). */
export function reloadOnce() {
  if (reloading) return true
  try {
    if (sessionStorage.getItem(RELOADED_KEY)) return false
    sessionStorage.setItem(RELOADED_KEY, '1')
  } catch {
    return false // Nothing to remember it with: never risk a loop.
  }
  reloading = true
  window.location.reload()
  return true
}

const never = () => new Promise(() => {})

/** React.lazy for a page. A missing page file reloads the tab (the loading
 * state stays up meanwhile); any other error is thrown unchanged. */
export function lazyPage(loader) {
  return lazy(() =>
    loader().catch((error) => {
      if (isChunkLoadError(error) && reloadOnce()) return never()
      throw error
    }),
  )
}

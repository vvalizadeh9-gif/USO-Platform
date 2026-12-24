// Going back on a phone (UEP-93). Every list, site, report, page of a report
// and sheet is an entry of the history, so the phone's own back button and the
// swipe from the edge close the top one first.
import { useCallback, useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

/** What each entry showed, by its number in the history of this tab. */
const trail = []
const indexNow = () => window.history.state?.idx ?? 0

/** Pages of one report, and the filters of one list, are the same place: the
 * arrow at the top leaves them all, the back button takes them one by one. */
export function placeOf({ pathname, search, state }) {
  const view = state?.layer?.view
  return `${pathname}?${new URLSearchParams(search).get('list') ?? ''}#${view ? JSON.stringify(view) : ''}`
}
export const markPlace = (location) => { trail[indexNow()] = placeOf(location) }

/** How many entries back the place before this one is, or null when this tab
 * began here. */
function stepsBack(place) {
  const now = indexNow()
  let i = now - 1
  while (i >= 0 && trail[i] === place) i -= 1
  return i >= 0 && trail[i] !== undefined ? i - now : null
}

/** The arrow at the top. @param {string} parent where it goes when a link opened this page */
export function useGoBack(parent) {
  const navigate = useNavigate(), location = useLocation()
  return useCallback(() => {
    const steps = stepsBack(placeOf(location))
    if (steps) navigate(steps)
    else navigate(parent, { replace: true })
  }, [navigate, location, parent])
}

/** What opened the sheet. The page behind it is inert by the time the sheet is
 * drawn, so what had the focus is noted at the press. */
let opener = null
export const focusOpener = () => opener?.focus({ preventScroll: true })

/**
 * What lies over the page, kept in the entry itself:
 *   sheet { name, ... }  rises from the bottom, the page stays behind it;
 *   view  { name, ... }  takes the whole screen, such as the details of a number.
 */
export function useLayers() {
  const navigate = useNavigate(), location = useLocation()
  const layer = location.state?.layer
  const push = useCallback((next) => {
    navigate({ pathname: location.pathname, search: location.search }, { state: { layer: next } })
  }, [navigate, location.pathname, location.search])
  return useMemo(() => ({
    sheet: layer?.sheet ?? null,
    view: layer?.view ?? null,
    openSheet: (sheet) => {
      if (!layer?.sheet) opener = document.activeElement
      push({ view: layer?.view, sheet })
    },
    openView: (view) => push({ view }),
    close: () => navigate(-1),
  }), [layer, push, navigate])
}

/** The filters of a page live in its address. `write` changes them where the
 * person stands; `{ push: true }` makes a new entry (the pages of a report).
 * @returns {[URLSearchParams, (next: URLSearchParams | string, options?: { push?: boolean }) => void]} */
export function useSearch() {
  const navigate = useNavigate(), { pathname, search, state } = useLocation()
  const view = state?.layer?.view
  const params = useMemo(() => new URLSearchParams(search), [search])
  const write = useCallback((next, { push = false } = {}) => {
    const text = String(next)
    navigate({ pathname, search: text && `?${text.replace(/^\?/, '')}` }, { replace: !push, state: view ? { layer: { view } } : null })
  }, [navigate, pathname, view])
  return [params, write]
}
/** The address with a few values changed; null and '' take one out. */
export function changed(params, changes) {
  const next = new URLSearchParams(params)
  for (const [key, value] of Object.entries(changes)) {
    if (value == null || value === '') next.delete(key)
    else next.set(key, String(value))
  }
  return next
}

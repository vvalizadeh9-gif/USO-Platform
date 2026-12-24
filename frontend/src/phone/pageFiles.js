// The files of the phone's pages (UEP-93). A report not opened yet has its
// file still on the server, and a phone in a lift cannot fetch it. So all of
// them (some 60 KB) are fetched once the first page stands; one that is
// missing all the same is asked for again, never by reloading the tab, which
// would empty the figures the phone holds.
import { createElement, lazy, useReducer } from 'react'
import { isChunkLoadError, lazyPage } from '../lib/lazyPage'

const loaders = new Set()

/** Fetches every page of the phone, quietly. */
export const fetchPages = () => loaders.forEach((load) => load().catch(() => {}))

/** Whether the server is there: then the file is gone after a deploy. */
const isServerThere = () => fetch('/', { method: 'HEAD', cache: 'no-store' }).then((answer) => answer.ok, () => false)

/** @param {() => Promise<{ default: React.ComponentType }>} load */
export function phonePage(load) {
  loaders.add(load)
  const loadOrSay = () => load().catch(async (error) => {
    if (!isChunkLoadError(error) || await isServerThere()) throw error
    return import('./PageMissing')
  })
  // `lazyPage` reloads for a new version; the rest is drawn in the page.
  let Page = lazyPage(loadOrSay)
  return function PhonePage(props) {
    const [, draw] = useReducer((n) => n + 1, 0)
    const again = () => { Page = lazy(loadOrSay); draw() }
    return createElement(Page, { ...props, onLoadAgain: again })
  }
}

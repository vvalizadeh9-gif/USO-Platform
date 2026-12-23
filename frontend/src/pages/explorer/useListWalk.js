import { useEffect, useState } from 'react'
import api from '../../api/client'
import { PAGE_SIZE, apiParams, keptList, readListState, rememberList } from './listModel'

/** One more page of the list the person came from, added to what is kept. */
async function growList(list) {
  const params = { ...apiParams(readListState(new URLSearchParams(list.search))), limit: PAGE_SIZE, cursor: list.nextCursor }
  const { data } = await api.get('/explorer/sites', { params })
  rememberList(list.search, { ...list, items: [...list.items, ...data.items], total: data.total, nextCursor: data.next_cursor, at: Date.now() })
}

/**
 * The sites before and after this one, in the order of the list the person
 * came from: `{ previous, next }`, each a site or null. Null as a whole when
 * the site was opened by a link, without a list.
 */
export default function useListWalk(siteId) {
  const [, grown] = useState(0)
  const list = keptList()
  const at = list ? list.items.findIndex((r) => String(r.id) === String(siteId)) : -1
  const isLast = at >= 0 && at === list.items.length - 1 && Boolean(list.nextCursor)
  // Back on the list, the keyboard is on the site that was open.
  useEffect(() => {
    if (at >= 0) list.opened = siteId
  }, [list, at, siteId])
  useEffect(() => {
    if (!isLast) return undefined
    let live = true
    growList(list).then(() => live && grown((n) => n + 1)).catch(() => {})
    return () => { live = false }
  }, [isLast, list])
  return at < 0 ? null : { previous: list.items[at - 1] ?? null, next: list.items[at + 1] ?? null }
}

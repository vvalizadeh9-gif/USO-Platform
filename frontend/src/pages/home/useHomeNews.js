import { useEffect, useRef, useState } from 'react'
import { APPS } from '../../shell/appRegistry'
import { formatNumber } from '../../lib/numbers'
import { CARD_APP } from './homeLogic'

const SHOW_MS = 5000

const ownCounts = (data) => new Map((data?.groups ?? []).flatMap((g) => g.tickets
  .filter((t) => t.holder === 'self')
  .map((t) => [t.queue_key, { group: g.key, count: t.count }])))

/**
 * What came in for the viewer between two reads of GET /me/home: the queues of
 * their own that grew. Null when none did.
 * @returns {{ text: string, groups: string[] } | null}
 */
export function newTasks(before, after) {
  if (!before || !after) return null
  const old = ownCounts(before)
  let count = 0
  const groups = new Set()
  for (const [key, now] of ownCounts(after)) {
    const more = now.count - (old.get(key)?.count ?? 0)
    if (more > 0) { count += more; groups.add(now.group) }
  }
  if (count === 0) return null
  const where = groups.size === 1 ? APPS.find((a) => a.id === CARD_APP[[...groups][0]])?.name : null
  return { text: `${formatNumber(count)} new ${count === 1 ? 'task' : 'tasks'}${where ? `, ${where}` : ''}`, groups: [...groups] }
}

/** The news of the last read while Home is open, for five seconds. */
export default function useHomeNews(data) {
  const last = useRef(data)
  const [news, setNews] = useState(null)
  useEffect(() => {
    const found = newTasks(last.current, data)
    if (data) last.current = data
    if (found) setNews(found)
  }, [data])
  useEffect(() => {
    if (!news) return undefined
    const id = setTimeout(() => setNews(null), SHOW_MS)
    return () => clearTimeout(id)
  }, [news])
  return news
}

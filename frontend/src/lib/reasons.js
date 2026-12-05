import { useEffect, useState } from 'react'
import api from '../api/client'

/**
 * The reasons people pick (UEP-40 Part G), managed in Admin › Reasons:
 * `dt-send-back` (Drive test › Tests, Send back) and `validation-return`
 * (ICT / CRA validation, Return). Each is `{ id, label, needs_note }`, active
 * only, in the admin's order.
 *
 * Read once per session and shared by every screen; `forgetReasons()` drops
 * the copy (Admin calls it after a change).
 */
const cache = new Map()

export function loadReasons(kind) {
  if (!cache.has(kind)) {
    const request = api
      .get(`/reasons/${kind}`)
      .then((r) => (Array.isArray(r.data) ? r.data : []))
      .catch(() => {
        cache.delete(kind)
        return []
      })
    cache.set(kind, request)
  }
  return cache.get(kind)
}

export function forgetReasons() {
  cache.clear()
}

/** The active reasons of one kind; an empty list while they load. */
export function useReasons(kind) {
  const [reasons, setReasons] = useState([])
  useEffect(() => {
    let live = true
    loadReasons(kind).then((list) => live && setReasons(list))
    return () => {
      live = false
    }
  }, [kind])
  return reasons
}

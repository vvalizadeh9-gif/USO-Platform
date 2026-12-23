import { useCallback, useState } from 'react'
import api from '../../api/client'
import { detailMessage } from '../../lib/apiError'
import { useReads } from '../../lib/useReads'

const boardOf = (period) => ({ url: '/pip/board', params: period })

/**
 * The PIPs of one or more months (`{ year, month }`), and one way to change
 * the first: a POST, then a fresh read.
 *
 * @returns {{ boards: object[] | null, error: string | null, reload: Function, busy: boolean,
 *   send: (path: string, body?: object) => Promise<string | null> }} send resolves to the reason when it was not saved.
 */
export function useBoard(...periods) {
  const { data: boards, error, reload } = useReads(periods.map(boardOf))
  const [busy, setBusy] = useState(false)
  const { year, month } = periods[0]
  const send = useCallback(async (path, body) => {
    setBusy(true)
    try {
      await api.post(`/pip/${path}`, { year, month, ...body })
      return null
    } catch (err) {
      return detailMessage(err, 'Not saved. Please try again.')
    } finally {
      await reload()
      setBusy(false)
    }
  }, [year, month, reload])
  return { boards, error, reload, busy, send }
}

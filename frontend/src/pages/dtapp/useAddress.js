import { useCallback } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { addressOf, resolveAddress } from '../../lib/dtAppAddress'

/**
 * The page and view of a staff address, and the ways to change them.
 *
 * @param {import('../../lib/dtAppAddress').AppPath} path
 */
export function useAddress(path) {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { address, redirect } = resolveAddress(path, params)
  const { tab, find } = address
  const onView = useCallback((view) => navigate(addressOf({ path, tab, view, find })), [navigate, path, tab, find])
  const { view } = address
  const onBatch = useCallback((batch) => navigate(addressOf({ path, tab, view, find, batch }), { replace: true }), [navigate, path, tab, view, find])
  return { address, redirect, onView, onBatch }
}

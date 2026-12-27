import { useAuth } from '../../context/AuthContext'
import { FEATURE, can } from '../../lib/access'
import { useFileExport } from '../../components/insights-kit/useFileExport'
import { VILLAGES_FILE } from './api'

/**
 * Export of an Acceptance list: one row per village, exactly the ones that the
 * page's filters show. The server builds it from the same query as the list.
 * @param {'todo' | 'history' | 'validation' | 'basket'} view
 * @param {Record<string, string | undefined>} params  the page's filters
 * @returns {{ onExport?: () => void, exporting: boolean }} the props of InsightsPage
 */
export function useVillageExport(view, params) {
  const { user } = useAuth()
  const { busy, save } = useFileExport()
  const asked = Object.fromEntries(Object.entries(params).filter(([, value]) => value))
  return {
    onExport: can(user, FEATURE.EXPORTS) ? () => save(VILLAGES_FILE, { view, ...asked }, `UEP-${params.authority}-villages.xlsx`) : undefined,
    exporting: busy,
  }
}

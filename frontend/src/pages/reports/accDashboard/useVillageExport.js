import { useCallback } from 'react'
import { useFileExport } from '../../../components/insights-kit/useFileExport'

/** Saves the villages of a selection as an Excel file, one row per village.
 * @returns {{ busy: boolean, save: (params: object) => Promise<void> }} */
export function useVillageExport() {
  const { busy, save } = useFileExport()
  const saveVillages = useCallback((params) => save('/acceptance/dashboard/export', params, 'acceptance-villages.xlsx'), [save])
  return { busy, save: saveVillages }
}

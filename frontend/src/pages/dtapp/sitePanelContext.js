import { createContext, useContext } from 'react'

export const SitePanelContext = createContext(() => {})

/** Opens a site's panel over the page. @returns {(site: { work_item_id: number, site_code: string }) => void} */
export const useOpenSite = () => useContext(SitePanelContext)

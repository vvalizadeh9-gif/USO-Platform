import { createContext } from 'react'

/** Set while a view loads out of sight (KeepViews): call it when it can be shown.
 * @type {React.Context<null | (() => void)>} */
export const ViewReadyContext = createContext(null)

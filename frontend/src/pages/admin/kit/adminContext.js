import { createContext, useContext } from 'react'

/**
 * What every Admin page shares (AdminArea):
 * `say(words, undo?)` the message at the foot, which outlives the page that
 * said it; `undo` is what takes the change back. `fail(err)` says why the
 * server refused. `moving`, `setMoving` the motion switch.
 */
export const AdminContext = createContext(null)
export const useAdmin = () => useContext(AdminContext)

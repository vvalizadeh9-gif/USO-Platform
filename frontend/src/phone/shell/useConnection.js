import { useSyncExternalStore } from 'react'
import { connection } from '../../api/connection'

/** Whether UEP answers, and how old the figures on the screen are.
 * @returns {import('../../api/connection').Connection} */
export const useConnection = () => useSyncExternalStore(connection.watch, connection.get)

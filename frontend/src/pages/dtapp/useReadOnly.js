import { useAuth } from '../../context/AuthContext'

/** A Viewer reads every list and decides nothing; the server says the same. */
export const useReadOnly = () => useAuth().user?.role?.name === 'Viewer'

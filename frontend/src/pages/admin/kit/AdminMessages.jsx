import { MotionConfig } from 'framer-motion'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import Glyph from '../../../components/insights-kit/Glyph'
import { detailMessage } from '../../../lib/apiError'
import { reducedMotion } from '../../../lib/motionPreference'
import { AdminContext } from './adminContext'
import '../../../styles/admin.css'

const TOAST_MS = 7000

function Toast({ toast, onUndo }) {
  return (
    <p className={`adm-toast${toast.bad ? ' is-bad' : ''}`} role={toast.bad ? 'alert' : undefined}>
      <Glyph name={toast.bad ? 'warning' : 'tick'} size={20} />{toast.said}
      {toast.undo && <button type="button" onClick={onUndo}>Undo</button>}
    </p>
  )
}

/** The messages at the foot of the page, for the Admin pages and for every other
 * page that takes files in with the parts of Admin > Data. */
export default function AdminMessages({ children }) {
  const [toast, setToast] = useState(null)
  useEffect(() => {
    if (!toast) return undefined
    const timer = setTimeout(() => setToast(null), TOAST_MS)
    return () => clearTimeout(timer)
  }, [toast])
  const say = useCallback((said, undo) => setToast({ id: Math.random(), said, undo }), [])
  const fail = useCallback((err) => setToast({ id: Math.random(), bad: true, said: detailMessage(err, 'That did not work. Try again.') }), [])
  const undo = async () => {
    const back = toast.undo
    setToast(null)
    try { await back(); say('Undone') } catch (err) { fail(err) }
  }
  const value = useMemo(() => ({ say, fail }), [say, fail])
  return (
    <AdminContext.Provider value={value}>
      <MotionConfig reducedMotion={reducedMotion() ? 'always' : 'never'}>
        {children}
      </MotionConfig>
      {createPortal(<div className="adm-app adm-toast-zone" role="status">{toast && <Toast key={toast.id} toast={toast} onUndo={undo} />}</div>, document.body)}
    </AdminContext.Provider>
  )
}

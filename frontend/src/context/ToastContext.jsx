// Short messages for the pages that are not on the work kit: useToast().
import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import WorkToast from '../components/work-kit/WorkToast'

const ToastContext = createContext(null)

const GOOD_MS = 4000
const BAD_MS = 7000

let idSeq = 0

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null) // the newest message takes the place

  useEffect(() => {
    if (!toast) return undefined
    const timer = setTimeout(() => setToast(null), toast.tone === 'bad' ? BAD_MS : GOOD_MS)
    return () => clearTimeout(timer)
  }, [toast])

  // One object for the provider's life: a new one per toast would re-run every
  // effect that depends on it, reloading the page the toast is about.
  const api = useMemo(() => {
    const push = (tone) => (title, body) => setToast({ id: ++idSeq, tone, title, body })
    return { success: push('good'), error: push('bad') }
  }, [])

  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast && <WorkToast key={toast.id} tone={toast.tone}><b>{toast.title}</b>{toast.body && <> {toast.body}</>}</WorkToast>}
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}

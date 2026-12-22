import { useCallback, useEffect, useMemo, useState } from 'react'
import WorkToast from './WorkToast'

const GOOD_MS = 3000
const BAD_MS = 7000

/** Short messages of a work page. @returns {{ say: { good: Function, bad: Function }, message: React.ReactNode }} */
export function useSay() {
  const [said, setSaid] = useState(null)
  useEffect(() => {
    if (!said) return undefined
    const timer = setTimeout(() => setSaid(null), said.tone === 'bad' ? BAD_MS : GOOD_MS)
    return () => clearTimeout(timer)
  }, [said])
  const put = useCallback((tone, text) => setSaid((old) => ({ tone, text, id: (old?.id ?? 0) + 1 })), [])
  const say = useMemo(() => ({ good: (text) => put('good', text), bad: (text) => put('bad', text) }), [put])
  return { say, message: said && <WorkToast key={said.id} tone={said.tone}>{said.text}</WorkToast> }
}

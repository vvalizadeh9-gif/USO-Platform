import { useEffect, useRef } from 'react'
import './checkStage'

/** The web component <uep-check-stage> in a React page.
 * @param {{ items: object[], open: boolean, onClose: () => void, onReplace: (id: number) => void }} props */
export default function CheckStage({ items, open, onClose, onReplace }) {
  const stage = useRef(null)
  const latest = useRef({})
  latest.current = { onClose, onReplace }
  useEffect(() => {
    const el = stage.current
    const close = () => latest.current.onClose()
    const replace = (e) => latest.current.onReplace(e.detail.id)
    el.addEventListener('stage-close', close)
    el.addEventListener('stage-replace', replace)
    return () => {
      el.removeEventListener('stage-close', close)
      el.removeEventListener('stage-replace', replace)
    }
  }, [])
  useEffect(() => { stage.current.data = { items } }, [items])
  useEffect(() => { if (open) stage.current.open(); else stage.current.close() }, [open])
  return <uep-check-stage ref={stage} />
}

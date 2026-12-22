import { useMemo, useState } from 'react'

const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files')

/** Files dropped anywhere on a form. Spread `bind` on it; `isOver` while one
 * is held over it. @param {(files: File[]) => void} onFiles */
export function useFileDrop(onFiles) {
  const [isOver, setOver] = useState(false)
  const bind = useMemo(() => ({
    onDragOver: (e) => { if (hasFiles(e)) { e.preventDefault(); setOver(true) } },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false) },
    onDrop: (e) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      setOver(false)
      onFiles([...e.dataTransfer.files])
    },
  }), [onFiles])
  return { isOver, bind }
}

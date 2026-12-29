import { forwardRef } from 'react'

/** The computer's file window, for one ZIP. */
const ZipPicker = forwardRef(function ZipPicker({ onPick }, ref) {
  const take = (e) => {
    const [file] = e.target.files
    e.target.value = ''
    if (file) onPick(file)
  }
  return <input ref={ref} type="file" hidden accept=".zip,.rar" aria-label="Site ZIP file" onChange={take} />
})

export default ZipPicker

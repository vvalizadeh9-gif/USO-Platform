import { useRef } from 'react'
import api from '../../api/client'
import Glyph from '../../components/insights-kit/Glyph'
import { useSaveFile } from './useSaveFile'
import { plural } from './words'

/** The whole assignment in one Excel file: its template, and the filled one
 * back. */
export default function BatchTools({ batch, decisions }) {
  const save = useSaveFile()
  const fileRef = useRef(null)
  const sent = batch.tasks.filter((task) => task.overall_result).length
  const upload = (file) => file && decisions.decide({
    call: async () => {
      const form = new FormData()
      form.append('file', file)
      const { data } = await api.post(`/hc/assignments/${batch.id}/upload`, form)
      return { text: `${plural(data.sites_applied, 'result')} read from the file` }
    },
  })
  return (
    <>
      <p><b>{batch.code}</b> {sent} of {plural(batch.tasks.length, 'site')} sent</p>
      <button type="button" className="ik-second-button dta-small" onClick={() => save(`/hc/assignments/${batch.id}/template`, `${batch.code}_healthcheck.xlsx`)}>
        <Glyph name="download" size={18} />Template
      </button>
      <button type="button" className="ik-second-button dta-small" disabled={decisions.busy} onClick={() => fileRef.current.click()}>
        <Glyph name="upload" size={18} />Upload results
      </button>
      <input ref={fileRef} type="file" accept=".xlsx,.xls" hidden aria-label="The filled Excel file"
        onChange={(e) => { upload(e.target.files[0]); e.target.value = '' }} />
    </>
  )
}

import { useState } from 'react'
import Glyph from '../../../components/insights-kit/Glyph'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE as F, can, meets } from '../../../lib/access'
import { useAdmin } from '../kit/adminContext'
import { Quiet } from '../kit/parts'
import { getFile } from './files'

const CELLS = Array.from({ length: 12 }, (_, i) => i)
const MOJRI = { any: [F.MOJRI_TEMPLATE, [F.MOJRI_UPLOAD, 'edit']] }

function Template({ name, note, icon, onGet, children }) {
  const { fail } = useAdmin()
  const [busy, setBusy] = useState(false)
  const get = async () => {
    setBusy(true)
    try { await onGet() } catch (err) { fail(err) }
    setBusy(false)
  }
  return (
    <li>
      <span className="adm-sheetpic" aria-hidden="true">{CELLS.map((i) => <i key={i} />)}<Glyph name={icon} size={24} /></span>
      <span><b>{name}</b><small>{note}</small>{children}</span>
      <Quiet aria-label={`Download the ${name} template`} disabled={busy} onClick={get}><Glyph name="download" size={18} />{busy ? 'Preparing' : 'Download'}</Quiet>
    </li>
  )
}

/** Excel files with the columns UEP reads. */
export default function Templates() {
  const { user } = useAuth()
  const [filled, setFilled] = useState(true)
  const work = can(user, F.DATA_IMPORT, 'edit')
  const mojri = meets(user, MOJRI)
  if (!work && !mojri) return null
  return (
    <section className="adm-card adm-templates" aria-label="Templates">
      <h2>Templates</h2><p>Excel files with the right columns.</p>
      <ul>
        {work && (
          <Template name="Drive test and acceptance" note="One row per site or village" icon="car" onGet={() => getFile('/data-import/template', 'UEP_import_template.xlsx', { current: filled ? 1 : 0 })}>
            <label className="adm-tick"><input type="checkbox" checked={filled} onChange={(e) => setFilled(e.target.checked)} />Fill in what UEP has now</label>
          </Template>
        )}
        {mojri && <Template name="Mojri" note="One row per village" icon="list" onGet={() => getFile('/mojri/template.xlsx', 'mojri_template.xlsx')} />}
      </ul>
    </section>
  )
}

import { useState } from 'react'
import Glyph from '../../../components/insights-kit/Glyph'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE as F, can, meets } from '../../../lib/access'
import { useAdmin } from '../kit/adminContext'
import { Quiet } from '../kit/parts'
import { BUDGET_FILES } from './budgetFiles'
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
  const cpm = can(user, F.CPM_IMPORT, 'edit')
  const budget = can(user, F.BUDGET_SOURCES, 'edit')
  if (!work && !mojri && !cpm && !budget) return null
  const current = filled ? 1 : 0
  const fill = <label className="adm-tick"><input type="checkbox" checked={filled} onChange={(e) => setFilled(e.target.checked)} />Fill in what UEP has now{budget && <small>not for CPM and Mojri</small>}</label>
  return (
    <section className={`adm-card adm-templates${budget ? ' is-many' : ''}`} aria-label="Templates">
      <h2>Templates</h2><p>Excel files with the right columns.</p>
      {budget && fill}
      <ul>
        {work && (
          <Template name="Drive test and acceptance" note="One row per site or village" icon="car" onGet={() => getFile('/data-import/template', 'UEP_import_template.xlsx', { current })}>
            {!budget && fill}
          </Template>
        )}
        {cpm && <Template name="CPM" note="One row per site" icon="table" onGet={() => getFile('/admin/cpm/template.xlsx', 'UEP_CPM_template.xlsx')} />}
        {mojri && <Template name="Mojri" note="One row per village" icon="list" onGet={() => getFile('/mojri/template.xlsx', 'mojri_template.xlsx')} />}
        {budget && BUDGET_FILES.map((b) => <Template key={b.key} name={b.name} note={b.note} icon={b.icon} onGet={() => getFile(b.url, b.file, { current })} />)}
      </ul>
    </section>
  )
}

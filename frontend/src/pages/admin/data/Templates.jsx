import { useEffect, useRef, useState } from 'react'
import Glyph from '../../../components/insights-kit/Glyph'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE as F, can, meets } from '../../../lib/access'
import { useAdmin } from '../kit/adminContext'
import { Quiet } from '../kit/parts'
import { BUDGET_FILES } from './budgetFiles'
import { getFile } from './files'

const MOJRI = { any: [F.MOJRI_TEMPLATE, [F.MOJRI_UPLOAD, 'edit']] }

function Template({ name, note, icon, kind, onGet }) {
  const { fail } = useAdmin()
  const [busy, setBusy] = useState(false)
  const get = async () => {
    setBusy(true)
    try { await onGet() } catch (err) { fail(err) }
    setBusy(false)
  }
  return (
    <li>
      <button type="button" aria-label={`Download the ${name} template`} aria-busy={busy} disabled={busy} onClick={get}>
        <span className={`up-kind is-${kind}`} aria-hidden="true"><Glyph name={icon} size={24} /></span>
        <span className="up-get" aria-hidden="true"><Glyph name="download" size={18} /></span>
        <b>{name}</b><small>{busy ? 'Preparing' : note}</small>
      </button>
    </li>
  )
}

/** Excel files with the columns UEP reads, in one menu. */
export default function Templates() {
  const { user } = useAuth()
  const [filled, setFilled] = useState(true)
  const [open, setOpen] = useState(false)
  const boxRef = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const shut = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !boxRef.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', shut)
    document.addEventListener('keydown', shut)
    return () => { document.removeEventListener('pointerdown', shut); document.removeEventListener('keydown', shut) }
  }, [open])
  const work = can(user, F.DATA_IMPORT, 'edit')
  const mojri = meets(user, MOJRI)
  const cpm = can(user, F.CPM_IMPORT, 'edit')
  const budget = can(user, F.BUDGET_SOURCES, 'edit')
  if (!work && !mojri && !cpm && !budget) return null
  const current = filled ? 1 : 0
  return (
    <div className="up-templates" ref={boxRef}>
      <Quiet aria-expanded={open} onClick={() => setOpen(!open)}><Glyph name="download" size={18} />Get a template</Quiet>
      {open && (
        <section className="adm-templates" aria-label="Templates">
          <ul>
            {work && <Template name="Drive test and acceptance" note="One row per site or village" icon="car" kind="dt" onGet={() => getFile('/data-import/template', 'UEP_import_template.xlsx', { current })} />}
            {cpm && <Template name="CPM" note="One row per site" icon="table" kind="cpm" onGet={() => getFile('/admin/cpm/template.xlsx', 'UEP_CPM_template.xlsx')} />}
            {mojri && <Template name="Mojri" note="One row per village" icon="list" kind="mojri" onGet={() => getFile('/mojri/template.xlsx', 'mojri_template.xlsx')} />}
            {budget && BUDGET_FILES.map((b) => <Template key={b.key} name={b.name} note={b.note} icon={b.icon} kind="budget" onGet={() => getFile(b.url, b.file, { current })} />)}
          </ul>
          {(work || budget) && <label className="adm-tick"><input type="checkbox" checked={filled} onChange={(e) => setFilled(e.target.checked)} />Fill in what UEP has now</label>}
        </section>
      )}
    </div>
  )
}

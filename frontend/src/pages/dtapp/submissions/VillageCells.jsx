import { Link } from 'react-router-dom'
import Glyph from '../../../components/insights-kit/Glyph'
import { Fa } from '../cells'
import { provinceName } from '../../../lib/provinceNames'

/** What Mojri says about a village, or where it stands, in words with an icon. */
export function StateMark({ state }) {
  if (!state) return null
  return (
    <span className={`dta-outcome${state.tone ? ` is-${state.tone}` : ''}`}>
      <Glyph name={state.icon} size={18} /><b>{state.label}</b>{state.note && <span>{state.note}</span>}
    </span>
  )
}

/** A batch by its number, which opens it. */
export function BatchLink({ number, none = 'Outside UEP' }) {
  if (number == null) return <span className="dta-quiet">{none}</span>
  return <Link to={`/submissions/batches/${number}`} className="dta-code" onClick={(e) => e.stopPropagation()}>#{number}</Link>
}

export const VILLAGE_ID_COLUMN = { key: 'code', label: 'Village ID', className: 'dta-c-vid', cell: (row) => row.village_code }
export const VILLAGE_COLUMN = { key: 'name', label: 'Village', className: 'dta-c-con', cell: (row) => <span title={row.village_name}><Fa>{row.village_name}</Fa></span> }

/** What the columns of a list of villages are sorted by. */
export const VILLAGE_VALUES = {
  site: (row) => row.site_code || '',
  code: (row) => row.village_code || '',
  name: (row) => row.village_name || '',
  province: (row) => provinceName(row.province),
}

/** Rows of single villages, as the find field reads them. */
export const withVillage = (rows) => rows.map((row) => ({ ...row, villages: [{ id: row.village_id, code: row.village_code, name: row.village_name }] }))

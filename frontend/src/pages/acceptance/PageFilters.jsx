import { Link } from 'react-router-dom'
import Glyph from '../../components/insights-kit/Glyph'
import SelectField from '../../components/insights-kit/SelectField'

/** A filter on the title row whose first choice is "all of them". */
export function AllOrOne({ label, all, options, value, onChange }) {
  return (
    <SelectField grow label={label} value={value} changed={Boolean(value)} onChange={onChange}
      options={[{ value: '', label: all }, ...options.map((o) => ({ value: String(o.id), label: o.name }))]} />
  )
}

export function ClearButton({ onClear }) {
  return (
    <button type="button" className="ik-clear" aria-label="Clear the filters" title="Clear the filters" onClick={onClear}>
      <Glyph name="close" />
    </button>
  )
}

export const ByLetterLink = ({ authority }) => (
  <Link to={`/filing/${authority.toLowerCase()}/letter`} className="wk-white"><Glyph name="file" size={18} />Fill by letter</Link>
)

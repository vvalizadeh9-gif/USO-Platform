import Glyph from '../../components/insights-kit/Glyph'
import { hasGone, letterDay } from '../../components/letter-path/letterPath'
import { provinceName } from '../../lib/provinceNames'
import '../../styles/letter-path.css'

const KIND = { ICT: 'ict', CRA: 'cra' }

/** Does the office that answers have the SSV letter? It only informs: a result
 * can be filled either way. */
export default function LetterNote({ row, authority }) {
  const kind = KIND[authority]
  if (!row.ssv_letters || !kind) return null
  const office = `${authority} ${provinceName(row.province)}`
  const gone = hasGone(row.ssv_letters, kind)
  const { no } = row.ssv_letters[kind] ?? {}
  return (
    <p className={`lp-note${gone ? '' : ' is-later'}`}>
      <Glyph name={gone ? 'letter' : 'history'} size={18} />
      <span>{gone ? <>{office} has the SSV letter: {no && <><b><bdi>{no}</bdi></b>, </>}{letterDay(row.ssv_letters, kind)}</> : `${office} does not have the SSV letter yet`}</span>
    </p>
  )
}

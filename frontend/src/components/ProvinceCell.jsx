import { provinceName, shortProvince } from '../lib/provinceNames'

/** A province in a narrow list: a long name is shortened by its words, not cut
 * in the middle, and the full one is the tooltip and what is read aloud. */
export default function ProvinceCell({ name }) {
  const full = provinceName(name)
  const short = shortProvince(name)
  if (short === full) return full
  return <span title={full}><span aria-hidden="true">{short}</span><span className="sr-only">{full}</span></span>
}

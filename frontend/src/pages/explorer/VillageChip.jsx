import { Fa } from '../../components/work/parts'

/** One village as a chip: its Persian name and its ID, on My drive tests.
 * Explorer's own pages use VillageTag. */
export default function VillageChip({ village }) {
  return (
    <span className="exv">
      <Fa className="exv-name">{village.name}</Fa>
      <span className="exv-code uw-num">{village.code || '—'}</span>
    </span>
  )
}

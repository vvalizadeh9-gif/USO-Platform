import { Note } from './CardParts'
import { Chip, Fa } from './cells'
import { plural } from './words'

const PO_WORDS = {
  new: (n, all) => (n < all ? `New PO for ${plural(n, 'village')}. The rest was part of your first PO.` : 'You receive a new PO.'),
  none: () => 'No new PO: it was Aghmari in CPM before, so it was part of your first PO.',
}

/** Why a tested site is here again: the villages CPM added, the PO, and the
 * ones that passed before, which need nothing (UEP-130).
 * @param {{ again: { added: number, po: 'new' | 'none', po_villages: number[], passed: object[] } }} props */
export default function RepeatNote({ again }) {
  const { added, po, po_villages: paid, passed } = again
  return (
    <div className="fx-repeat">
      <Note icon="renew" title={`CPM added ${plural(added, 'village')}. Test only ${added === 1 ? 'this village' : 'these villages'}.`}>
        <span>{PO_WORDS[po](paid.length, added)}</span>
      </Note>
      {passed.length > 0 && (
        <details>
          <summary>Tested before, nothing to do: {plural(passed.length, 'village')}</summary>
          <ul>{passed.map((v) => <li key={v.id}><Fa>{v.name || v.code}</Fa><Chip tone="good">Passed</Chip></li>)}</ul>
        </details>
      )}
    </div>
  )
}

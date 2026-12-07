// "Jump to": one search across every breakdown this role may see, grouped by
// dimension. Picking an entity switches the list to its dimension and opens
// its details.
import { useMemo, useState } from 'react'
import { Modal } from '../../../components/ui'
import { BREAKDOWNS } from './model'
import { StatusPill } from './AreaParts'

const MAX_PER_GROUP = 8

export default function AreaPalette({ open, tables, loading, error, onPick, onClose }) {
  const [query, setQuery] = useState('')
  const groups = useMemo(() => {
    const q = query.trim().toLocaleLowerCase()
    return (tables ?? [])
      .map(({ breakdown, rows }) => ({
        breakdown,
        rows: rows.filter((r) => !q || r.name.toLocaleLowerCase().includes(q)).slice(0, MAX_PER_GROUP),
      }))
      .filter((g) => g.rows.length)
  }, [tables, query])

  const close = () => {
    setQuery('')
    onClose()
  }
  const pick = (breakdown, row) => {
    setQuery('')
    onPick(breakdown, row)
  }
  const first = groups[0]

  return (
    <Modal open={open} onClose={close} title="Jump to" size="md">
      <div className="ar-palette">
        <input
          className="ar-input ar-palette-input"
          type="search"
          autoFocus
          placeholder="Province, CRA region, contractor, coordinator or regional manager"
          aria-label="Jump to"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && first) pick(first.breakdown, first.rows[0])
          }}
        />
        <div className="ar-palette-results">
          {loading && <p className="ar-empty">Loading…</p>}
          {error && <p className="ar-empty" role="alert">{error}</p>}
          {!loading && !error && groups.length === 0 && <p className="ar-empty">No match.</p>}
          {groups.map((g) => (
            <section key={g.breakdown} aria-label={BREAKDOWNS[g.breakdown].label}>
              <h3 className="ar-palette-group">{BREAKDOWNS[g.breakdown].label}</h3>
              {g.rows.map((row) => (
                <button key={row.name} type="button" className="ar-palette-item"
                  onClick={() => pick(g.breakdown, row)}>
                  <span dir="auto">{row.name}</span>
                  <StatusPill status={row.status} />
                </button>
              ))}
            </section>
          ))}
        </div>
      </div>
    </Modal>
  )
}

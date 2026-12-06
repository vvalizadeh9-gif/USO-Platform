// The progress bar: one slim card of six equal cells (five for a contractor)
// split by hairlines. Each cell is one button that opens the villages behind
// it. The first has no bar; every other shows its share of the step before it
// (the server's `pct`, against `base_label`).
import { Num } from './parts'
import { fmtN, fmtPct, tileAria } from './statusModel'

export default function PipelineChain({ chain, onOpen }) {
  return (
    <section className="st-chain" aria-label="Progress" style={{ '--st-cells': chain.length }}>
      {chain.map((tile) => (
        <Cell key={tile.key} tile={tile} onOpen={onOpen} />
      ))}
    </section>
  )
}

function Cell({ tile, onOpen }) {
  const empty = tile.villages === 0
  const fill = tile.base && tile.pct != null ? Math.min(tile.pct / 100, 1) : 0
  return (
    <button
      type="button"
      className="st-cell"
      data-step={tile.key}
      aria-label={tileAria(tile)}
      aria-disabled={empty || undefined}
      onClick={empty ? undefined : () => onOpen(tile)}
    >
      <span className="st-cell-top">
        <span className="st-cell-label">{tile.authority ? `${tile.authority} ${tile.label}` : tile.label}</span>
        {tile.base && <Num className="st-cell-pct">{fmtPct(tile.pct)}</Num>}
      </span>
      <span className="st-cell-villages">
        <Num className={empty ? 'is-zero' : undefined}>{fmtN(tile.villages)}</Num>
        <span className="st-unit">villages</span>
      </span>
      <span className="st-cell-sites">
        <Num className={empty ? 'is-zero' : undefined}>{fmtN(tile.sites)}</Num> sites
      </span>
      {tile.base && (
        <span className="st-line" aria-hidden="true">
          <span className="st-bar" data-step={tile.key} style={{ transform: `scaleX(${fill})` }} />
        </span>
      )}
    </button>
  )
}

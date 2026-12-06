// The progress chain: six cards (five for a contractor) joined by chevrons.
// Each card is one button that opens the villages behind it. The first card
// has no bar; every other shows its share of the step before it.
import { Fragment } from 'react'
import Icon from '../../../components/Icon'
import { Num } from './parts'
import { fmtN, fmtPct, tileAria } from './statusModel'

export default function PipelineChain({ chain, onOpen }) {
  return (
    <section className="st-chain" aria-label="Progress">
      {chain.map((tile, i) => (
        <Fragment key={tile.key}>
          {i > 0 && (
            <span className="st-chev" aria-hidden="true">
              <Icon name="chevron--right" size={16} />
            </span>
          )}
          <Tile tile={tile} onOpen={onOpen} />
        </Fragment>
      ))}
    </section>
  )
}

function Tile({ tile, onOpen }) {
  const empty = tile.villages === 0
  const fill = tile.base && tile.pct != null ? Math.min(tile.pct / 100, 1) : 0
  return (
    <button
      type="button"
      className="st-tile"
      data-step={tile.key}
      aria-label={tileAria(tile)}
      aria-disabled={empty || undefined}
      onClick={empty ? undefined : () => onOpen(tile)}
    >
      <span className="st-tile-label">
        {tile.authority && <span className={`st-tag st-tag-${tile.authority.toLowerCase()}`}>{tile.authority}</span>}
        {tile.label}
      </span>
      <span className="st-tile-figure">
        <Num className={`st-tile-v${empty ? ' is-zero' : ''}`}>{fmtN(tile.villages)}</Num>
        <span className="st-unit">villages</span>
      </span>
      <span className="st-tile-sites">
        <Num className={empty ? 'is-zero' : undefined}>{fmtN(tile.sites)}</Num> sites
      </span>
      {tile.base ? (
        <span className="st-track" aria-hidden="true">
          <span className="st-bar" data-step={tile.key} style={{ transform: `scaleX(${fill})` }} />
        </span>
      ) : (
        <span className="st-track-gap" aria-hidden="true" />
      )}
      <span className="st-tile-sub">{tile.base ? `${fmtPct(tile.pct)} of ${tile.base_label}` : ' '}</span>
    </button>
  )
}

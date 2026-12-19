// The five chain cards over every Status tab (UEP-51: the one stat tile of
// Drive test and Acceptance): villages, sites under them, the share of its
// base step with its bar, and "+n vs national" when the scope is narrower than
// the country. A card whose villages are still waiting somewhere opens the
// "who holds it" panel for the stage that holds them; the header Export
// downloads the page.
import StatTile from '../../../components/StatTile'
import { chainCards, fmtVs } from './model'

const DOT = {
  assigned: 'var(--uep-ins-pending)', on_air: 'var(--uep-ins-air)', dt_done: 'var(--uep-ins-done)',
  ict_approved: 'var(--uep-ins-done)', cra_approved: 'var(--uep-ins-done)', both_approved: 'var(--uep-ins-done)',
}
// A card opens the box that holds its villages next: on air → drive test.
const HELD_IN = { on_air: 'dt', dt_done: 'ict', ict_approved: 'cra' }

export default function ChainCards({ chain, own, onOpen }) {
  const cards = chainCards(chain, own)
  return (
    <section className={`ins-chain is-${cards.length}`} aria-label="Where everything stands">
      {cards.map((card, i) => {
        const box = HELD_IN[card.key]
        const open = box && card.villages > 0 && onOpen
        return (
          <StatTile
            key={card.key}
            style={{ '--i': i }}
            dot={DOT[card.key]}
            label={card.label}
            value={card.villages}
            sub={<>
              <strong>{card.sites.toLocaleString('en-US')}</strong> {card.siteNoun}
              {card.vsNational != null && (
                <> <span className={`ins-pill ${card.vsNational >= 0 ? 'is-ok' : 'is-bad'}`}>{fmtVs(Math.round(card.vsNational))}</span></>
              )}
            </>}
            side={card.pct == null ? undefined : { value: `${Math.round(card.pct)}%`, caption: `of ${card.of}` }}
            bar={card.pct == null ? 1 : card.pct / 100}
            data-testid={`chain-${card.key}`}
            onClick={open ? () => onOpen([{ key: 'col', value: box }]) : undefined}
            aria-label={open ? `${card.label}: ${card.villages.toLocaleString('en-US')} villages. Show who holds the rest` : undefined}
          />
        )
      })}
    </section>
  )
}

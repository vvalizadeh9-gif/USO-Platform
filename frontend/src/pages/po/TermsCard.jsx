import { CATEGORIES, dayText } from './model'

const PERCENT = 100

/** The contractors of the list. Their category and advance payment drive every amount. */
export default function TermsCard({ jobs, terms, bonus, onTerm }) {
  const names = [...new Set(jobs.filter((j) => j.kind !== 'ti_update').map((j) => j.supplier))]
    .map((name) => ({ name, own: jobs.filter((j) => j.supplier === name && j.kind !== 'ti_update') }))
    .sort((a, b) => b.own.length - a.own.length || a.name.localeCompare(b.name))
  const percent = Math.round(bonus * PERCENT)
  return (
    <section className="ik-card po-terms" aria-labelledby="po-terms">
      <header><div><h2 id="po-terms">Contractor terms</h2><p>From the last PO of each one. Change what is different now.</p></div></header>
      {names.length === 0 ? <p className="ik-note">No contractor in this list.</p> : (
        <ul className="po-scroll">
          {names.map(({ name, own }) => {
            const term = terms[name] ?? {}, forced = own.every((j) => j.forced)
            return (
              <li key={name}>
                <div><b title={name}>{name}</b><small title={term.order ? `Order ${term.order}, ${dayText(term.day)}` : undefined}>{own.length} {own.length === 1 ? 'PO' : 'POs'}{term.order ? `, last is ${term.order}` : ', none in 1405'}</small></div>
                {forced ? <span className="po-rule" title="Region 10 and Bushehr are always category A">A by rule</span> : (
                  <div className="po-cats" role="group" aria-label={`Category of ${name}`}>
                    {CATEGORIES.map((c) => <button key={c} type="button" aria-pressed={term.category === c} onClick={() => onTerm(name, { category: c })}>{c}</button>)}
                  </div>
                )}
                <button type="button" className="po-bonus" aria-pressed={Boolean(term.bonus)} title={`No advance payment adds ${percent}%`} onClick={() => onTerm(name, { bonus: !term.bonus })}>+{percent}%</button>
              </li>
            )
          })}
        </ul>
      )}
      <footer>+{percent}% is for a contractor who works without advance payment.</footer>
    </section>
  )
}

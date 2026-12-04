// One quiet mark per requested technology (UEP-32, restyled in UEP-35): a
// coloured dot and the name. Read-only status, so nothing about it looks
// clickable: no box, no border, no hover.
const WORDS = { approved: 'approved', rejected: 'rejected', waiting: 'waiting', in_validation: 'in validation', not_filed: 'not filed' }

export default function TechChips({ techs }) {
  return (
    <span className="fr-techs">
      {techs.map((t) => (
        <span key={t.tech} className={`fr-tmark is-${t.state}`} title={`${t.tech} ${WORDS[t.state] || t.state}`}>
          <i aria-hidden="true" />{t.tech}<span className="sr-only"> {WORDS[t.state] || t.state}</span>
        </span>
      ))}
    </span>
  )
}

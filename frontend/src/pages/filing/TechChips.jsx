// One 22px chip per requested technology, coloured by its state (UEP-32).
const WORDS = { approved: 'approved', rejected: 'rejected', waiting: 'waiting', in_validation: 'in validation', not_filed: 'not filed' }

export default function TechChips({ techs }) {
  return (
    <span className="fr-techs">
      {techs.map((t) => (
        <span key={t.tech} className={`fr-tech is-${t.state}`} title={`${t.tech} ${WORDS[t.state] || t.state}`}>
          {t.tech}
        </span>
      ))}
    </span>
  )
}

import Glyph from '../../../components/insights-kit/Glyph'

const NAMES = ['Upload ZIP', 'Pass all KPIs', 'Test date', 'Send']

/** Where the contractor is on the way to sending: `at` is the step to do now. */
export default function Steps({ at, isBad }) {
  const stateOf = (n) => (n < at ? 'done' : n > at ? 'next' : isBad ? 'bad' : 'now')
  return (
    <ol className="sp-way" aria-label="Steps">
      {NAMES.map((name, n) => (
        <li key={name} className={`is-${stateOf(n)}`} aria-current={n === at ? 'step' : undefined}>
          <i aria-hidden="true">{n < at ? <Glyph name="tick" size={12} /> : n === at && isBad ? <Glyph name="close" size={12} /> : n + 1}</i>
          {name}{n < at && <span className="sr-only">, done</span>}
        </li>
      ))}
    </ol>
  )
}

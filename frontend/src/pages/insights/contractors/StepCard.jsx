import { useId } from 'react'

/** One of the four boxes: the same size in the same place on every view. */
export default function StepCard({ title, sub, beside, children }) {
  const id = useId()
  return (
    <section className="ik-card cp-card" aria-labelledby={id}>
      <header>
        <div>
          <h2 id={id}>{title}</h2>
          {sub && <p>{sub}</p>}
        </div>
        {beside}
      </header>
      {children}
    </section>
  )
}

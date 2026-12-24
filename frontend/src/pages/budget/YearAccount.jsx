import { SEEN, count, inT } from './model'
import { Line } from './parts'

/** The account of one year: what came in, what the budget covers, and what moves on. */
export default function YearAccount({ row: r, extra, assigned }) {
  const { year } = r
  const jobs = (n) => `${count(n)} jobs`
  return (
    <div className="bu-account">
      <Line name="Allocated" note={`${inT(assigned)} assigned`} value={r.budget} className="is-top" />
      <Line name="Site cost" note={jobs(r.jobs)} value={r.site_cost} />
      <Line name="Extra cost" note="same jobs" value={r.extra_cost} />
      {r.came_count > 0 && <Line name={`From ${year - 1}`} note={`${jobs(r.came_count)}${r.raised > SEEN ? `, +${inT(r.raised)} new price` : ''}`} value={r.came_in} />}
      {r.took_count > 0 && <Line name={`Back from ${year + 1}`} note={jobs(r.took_count)} value={r.took_back} />}
      <Line name="Used" note={extra >= SEEN && `${inT(extra)} is extra cost`} value={r.used} className="is-sum" />
      {r.sent_count > 0 && <Line name={`Back to ${year - 1}`} note={jobs(r.sent_count)} value={r.sent_back} className="is-end is-back" />}
      {r.next_count > 0 && <Line name={`To ${year + 1}`} note={jobs(r.next_count)} value={r.next} className="is-end is-late" />}
      {r.left >= SEEN && <Line name="Not used" value={r.left} className="is-end" />}
    </div>
  )
}

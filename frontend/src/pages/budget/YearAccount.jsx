import { yearLines } from './model'
import { Line } from './parts'

/** The account of one year: what came in, what the budget covers, and what moves on. */
export default function YearAccount({ row, extra, assigned }) {
  return <div className="bu-account">{yearLines(row, { extra, assigned }).map((line) => <Line key={line.name} {...line} />)}</div>
}

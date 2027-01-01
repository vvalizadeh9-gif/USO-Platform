import DetailsDrawer from '../../../components/insights-kit/DetailsDrawer'
import { EXAMPLE, rangeOf } from './model'

/** The rule of the grade, on five plain cases.
 * @param {{ limits: { grades: object[], min_base: object }, onClose: () => void }} props */
export default function GradeGuide({ limits, onClose }) {
  return (
    <DetailsDrawer path={[{ key: 'grade', name: 'How the grade works' }]} onStep={() => {}} onClose={onClose}
      summary="Percentage first, then quantity">
      <GradeRules limits={limits} />
    </DetailsDrawer>
  )
}

/** The same words on the computer and on the phone. */
export function GradeRules({ limits: { grades, min_base: least } }) {
  return (
    <>
      <ol className="rank-rules">
        <li><b>Percentage gives the grade and the place</b>
          <p>One month and Year to date: done, out of the approved plan.</p>
          <p>All to date: done, out of the assigned work that is due.</p></li>
        <li><b>Quantity decides between equals</b>
          <p>With the same percentage, whoever did more stands first.</p></li>
      </ol>
      <h3 id="rank-bands">Grades</h3>
      <table className="rank-table is-bands" aria-labelledby="rank-bands">
        <tbody>{grades.map(({ grade, name }, i) => <tr key={grade}><th scope="row"><b>{grade}</b> {name}</th><td>{rangeOf(grades, i)}</td></tr>)}</tbody>
      </table>
      <h3 id="rank-example">Example</h3>
      <table className="rank-table" aria-labelledby="rank-example">
        <thead><tr><th scope="col">Place</th><th scope="col">Done</th><th scope="col">Percentage</th><th scope="col">Grade</th></tr></thead>
        <tbody>
          {EXAMPLE.map(({ qty, base, pct, grade }, i) => (
            <tr key={qty}><th scope="row">{i + 1}</th><td>{qty} of {base}</td><td>{pct}%</td><td><b>{grade}</b></td></tr>
          ))}
        </tbody>
      </table>
      <h3>No grade</h3>
      <p className="ik-quiet">No approved plan, or fewer than {least.all} to compare with ({least.month} in one month). They stand last, without a place.</p>
    </>
  )
}

/** Grey shapes in the layout of a list and a form, while the page loads.
 * `head`: what is at the top of the list already. */
export default function WorkBones({ head }) {
  return (
    <>
      <div className="wk-work is-bones">
        <div className="ik-card wk-card">{head}<div className="ik-bones"><i /><i /></div></div>
        <div className="ik-card ik-bones"><i /><i /></div>
      </div>
      <p className="sr-only" role="status">Loading the page</p>
    </>
  )
}

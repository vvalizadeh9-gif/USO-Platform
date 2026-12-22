/** Grey shapes in the layout of a list and a form, while the page loads. */
export default function WorkBones() {
  return (
    <>
      <div className="wk-work">
        {['list', 'form'].map((part) => <div key={part} className="ik-card ik-bones"><i /><i /></div>)}
      </div>
      <p className="sr-only" role="status">Loading the page</p>
    </>
  )
}

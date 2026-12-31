import { useMemo, useState } from 'react'
import DtAppPage from './DtAppPage'
import KeepViews from './KeepViews'
import MyActions from './MyActions'
import SitesHistory from './SitesHistory'
import { useDecisions } from './useDecisions'

const OPTIONS = [{ value: 'sites', label: 'Sites' }, { value: 'mine', label: 'My actions' }]

function MyActionsPage({ views }) {
  const decisions = useDecisions(async () => {})
  return (
    <DtAppPage title="Site history" views={views} message={decisions.message}>
      <MyActions busy={decisions.busy} onUndo={decisions.undo} />
    </DtAppPage>
  )
}

/** Site history: every site and its story, and what you did, with Undo. The
 * past of one step is the last tab of its own page.
 * @param {{ view: 'sites' | 'mine', onView: Function, find?: string }} props */
export default function HistoryPage({ view, onView, find }) {
  const [firstFind] = useState(find)
  const views = useMemo(() => ({ value: view, onChange: onView, options: OPTIONS }), [view, onView])
  return (
    <KeepViews id={view}>
      {view === 'mine' ? <MyActionsPage views={views} /> : <SitesHistory views={views} find={firstFind} />}
    </KeepViews>
  )
}

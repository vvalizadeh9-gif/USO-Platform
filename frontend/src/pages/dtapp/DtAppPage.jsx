import { useContext, useLayoutEffect, useMemo, useRef, useState } from 'react'
import InsightsPage from '../../components/insights-kit/InsightsPage'
import { InsightsFailed } from '../../components/insights-kit/PageStates'
import DrawnTick from '../../components/work-kit/DrawnTick'
import WorkBones from '../../components/work-kit/WorkBones'
import ListHead, { ListHeadContext } from './ListHead'
import { SitePanelProvider } from './SitePanel'
import StepBar from './StepBar'
import { ViewReadyContext } from './viewReady'
import '../../styles/work-kit.css'
import '../../styles/dt-app.css'

/** How long after one page of the app has gone the next one still follows it. */
const FOLLOWS_MS = 3000
let open = 0
let leftAt = -Infinity

/** True for a page that comes from another page of the app: only its content
 * changes, so nothing that stays may enter again. */
function useFollows() {
  const [follows] = useState(() => open > 0 || performance.now() - leftAt < FOLLOWS_MS)
  useLayoutEffect(() => {
    open += 1
    return () => {
      open -= 1
      leftAt = performance.now()
    }
  }, [])
  return follows
}

/** Nothing waits here: the good news, in place of the list. The tabs to the
 * other views stay above it. */
export function NothingHere({ title, children }) {
  return (
    <section className="ik-card wk-card">
      <ListHead />
      <div className="dta-nothing">
        <span><DrawnTick size={28} /></span>
        <b>{title}</b>
        <p>{children}</p>
      </div>
    </section>
  )
}

/**
 * The frame of every page of the Drive test app (UEP-83): title,
 * the steps of a site, find, Export, the message of the last decision,
 * and the site panel that opens from any site code. `views`, "N late" and the
 * filters are drawn by <ListHead>, in the card of the list they change.
 *
 * @param {{ title: string, views?: { value: string, onChange: Function, options: object[] },
 *   filters?: ReturnType<import('./useListView').useListView>['filters'],
 *   flag?: { count: number, words?: string, on: boolean, onToggle: () => void },
 *   onExport?: () => void, exporting?: boolean, exportOff?: boolean, message?: React.ReactNode,
 *   load?: { data: unknown, error: boolean, reload: () => void }, what?: string, back?: object, children: React.ReactNode }} props
 *   load: while it has no data, the page shows its bones, or that it failed.
 */
export default function DtAppPage({ title, views, filters, flag, onExport, exporting, exportOff, message, load, what = 'This list', back, children }) {
  const ready = !load || load.data != null
  const follows = useFollows()
  // Another tab of the list is being read: the list that is there stays until
  // the new one has come, so the page never goes blank between two tabs.
  const held = useRef(null)
  if (ready) held.current = children
  else if (load.error) held.current = null
  const isWaiting = !ready && held.current != null
  // This page may be loading out of sight, behind the view of the tab before.
  const show = useContext(ViewReadyContext)
  const isSettled = ready || Boolean(load?.error)
  useLayoutEffect(() => { if (isSettled) show?.() }, [isSettled, show])
  const listHead = useMemo(() => ({ views, filters, flag }), [views, filters, flag])
  return (
    <SitePanelProvider>
      <ListHeadContext.Provider value={listHead}>
      <InsightsPage title={title} className={`dta-page is-full${follows ? ' is-next' : ''}${isWaiting ? ' is-waiting' : ''}`} still={follows} onExport={onExport} exporting={exporting} exportOff={exportOff || !ready} back={back}
        find={filters?.onFind && { hint: 'Find a site or village in this list', value: filters.find, onChange: filters.onFind }}
        switcher={<StepBar />}>
        {ready ? children : load.error ? <InsightsFailed onRetry={load.reload} what={what} /> : held.current ?? <WorkBones head={<ListHead ready={false} />} />}
      </InsightsPage>
      </ListHeadContext.Provider>
      {message}
    </SitePanelProvider>
  )
}

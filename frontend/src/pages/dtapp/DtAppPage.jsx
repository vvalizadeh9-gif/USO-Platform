import Glyph from '../../components/insights-kit/Glyph'
import InsightsPage from '../../components/insights-kit/InsightsPage'
import { InsightsFailed } from '../../components/insights-kit/PageStates'
import SelectField from '../../components/insights-kit/SelectField'
import DrawnTick from '../../components/work-kit/DrawnTick'
import GlidingTabs from '../../components/work-kit/GlidingTabs'
import WorkBones from '../../components/work-kit/WorkBones'
import { SitePanelProvider } from './SitePanel'
import '../../styles/work-kit.css'
import '../../styles/dt-app.css'

function LateFlag({ count, words = 'late', on, onToggle }) {
  if (!count && !on) return null
  const text = `${count} ${words}`
  return <button type="button" className="dta-late" aria-pressed={on} aria-label={`Show only the ${text}`} onClick={onToggle}>{text}</button>
}

function FindField({ value, onChange }) {
  return (
    <label className={`dta-find${value ? ' is-set' : ''}`}>
      <Glyph name="search" size={18} />
      <input type="text" autoComplete="off" value={value} placeholder="Site or village" aria-label="Find a site or village in this list"
        onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

function Filters({ views, filters }) {
  return (
    <>
      {views && <GlidingTabs label="Show" {...views} />}
      {filters?.onFind && <FindField value={filters.find} onChange={filters.onFind} />}
      {filters?.selects?.map((select) => <SelectField {...select} key={select.key} grow changed={Boolean(select.value)} />)}
      {filters?.changed && (
        <button type="button" className="ik-clear" aria-label="Clear all filters" title="Clear all filters" onClick={filters.onClear}><Glyph name="close" /></button>
      )}
    </>
  )
}

/** Nothing waits here: the good news, in place of the list. */
export function NothingHere({ title, children }) {
  return (
    <section className="ik-card dta-nothing">
      <span><DrawnTick size={28} /></span>
      <b>{title}</b>
      <p>{children}</p>
    </section>
  )
}

/**
 * The frame of every page of the Drive test app (UEP-83): title, "N late",
 * the word switch, find and filters, Export, the message of the last decision,
 * and the site panel that opens from any site code.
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
  return (
    <SitePanelProvider>
      <InsightsPage title={title} className="dta-page" onExport={onExport} exporting={exporting} exportOff={exportOff || !ready} back={back}
        switcher={flag && ready && <LateFlag {...flag} />} filters={(views || filters) && <Filters views={views} filters={filters} />}>
        {ready ? children : load.error ? <InsightsFailed onRetry={load.reload} what={what} /> : <WorkBones />}
      </InsightsPage>
      {message}
    </SitePanelProvider>
  )
}

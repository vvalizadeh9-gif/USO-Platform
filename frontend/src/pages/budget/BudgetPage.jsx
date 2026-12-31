import { useMemo, useState } from 'react'
import InsightsCard, { RoundButton } from '../../components/insights-kit/InsightsCard'
import InsightsPage from '../../components/insights-kit/InsightsPage'
import { InsightsFailed } from '../../components/insights-kit/PageStates'
import SelectField from '../../components/insights-kit/SelectField'
import WordSwitch from '../../components/insights-kit/WordSwitch'
import { useFileExport } from '../../components/insights-kit/useFileExport'
import Glyph from '../../components/insights-kit/Glyph'
import { useAuth } from '../../context/AuthContext'
import { FEATURE, can } from '../../lib/access'
import { detailMessage } from '../../lib/apiError'
import { useFetch } from '../drivetest/dashboard/hooks'
import MovesCard from './MovesCard'
import ProvincesView from './ProvincesView'
import Sources from './Sources'
import YearAccount from './YearAccount'
import YearsCard from './YearsCard'
import { DATES, MOVED, firstYear, totalsOf, viewOf } from './model'
import { Total } from './parts'
import '../../styles/budget.css'

const VIEWS = [{ value: 'years', label: 'Budget' }, { value: 'moves', label: 'Moves year by year' }, { value: 'provinces', label: 'Provinces' }]
const SOURCES = { value: 'sources', label: 'Sources' }
const TICKED = { asg: false, air: true, dt: false, ok: true, dep: false }
const FORBIDDEN = 403

function Totals({ model }) {
  const { lead, whole, parts } = totalsOf(model)
  const card = ({ key, ...total }, more) => <Total key={key} {...total} {...more} />
  return (
    <section className="ik-totals" data-parts="2" aria-label="Totals">
      {lead.map((total) => card(total, { className: 'is-lead' }))}
      <div className="ik-total-group is-linked">
        {card(whole)}
        <div className="ik-total-parts" style={{ '--parts': 2 }}>{parts.map((total, i) => card(total, { sign: i ? '+' : '=' }))}</div>
      </div>
    </section>
  )
}

function Figures({ data, view }) {
  const model = useMemo(() => viewOf(data), [data])
  const { rows, steps, years } = model
  const [year, setYear] = useState(() => firstYear(data))
  const [on, setOn] = useState(TICKED)
  // The account of one year opens with a press on that year.
  const [isOpen, setOpen] = useState(false)
  const at = Math.max(0, years.indexOf(year)), shared = { year: isOpen ? years[at] : null, onYear: (next) => { setOpen(!(isOpen && next === years[at])); setYear(next) } }
  return (
    <>
      <Totals model={model} />
      {view === 'provinces' ? <ProvincesView {...model} /> : (
        <div className={`bu-board${isOpen ? '' : ' is-whole'}`}>
          {view === 'years'
            ? <YearsCard {...model} {...shared} on={on} onTick={(key) => setOn((now) => ({ ...now, [key]: !now[key] }))} />
            : <MovesCard rows={rows} {...shared} />}
          {isOpen && <InsightsCard area="held" title={String(years[at])} tools={<RoundButton glyph="close" label="Close the year" onClick={() => setOpen(false)} />}>
            <YearAccount key={at} row={rows[at]} extra={steps.extra.air[at]} assigned={steps.years.asg[at]} />
          </InsightsCard>}
        </div>
      )}
    </>
  )
}

/** Before the allocated budget and the price book are in, there is nothing to count. */
function Missing({ names, onSources }) {
  return (
    <div className="ik-card bu-missing">
      <Glyph name="file" size={28} />
      <b>{names.join(' and ')} {names.length > 1 ? 'are' : 'is'} not in UEP yet</b>
      {onSources
        ? <><span>Upload the Excel file, and the budget is counted at once.</span><button type="button" className="ik-main-button" onClick={onSources}>Go to Sources</button></>
        : <span>The project manager can upload the Excel file here.</span>}
    </div>
  )
}

/** Budget (UEP-92): the allocated budget against what was assigned, used, tested, accepted and depreciated. */
export default function BudgetPage() {
  const { user } = useAuth()
  const [view, setView] = useState('years')
  const [date, setDate] = useState('onair')
  const [moved, setMoved] = useState('new')
  const params = { price_date: date, moved }
  const { data, error, reload } = useFetch('/budget', params)
  const { busy, save } = useFileExport()
  const seesSources = can(user, FEATURE.BUDGET_SOURCES), sources = view === SOURCES.value
  const mayExport = can(user, FEATURE.EXPORTS) && data?.ready && !sources
  const denied = error?.response?.status === FORBIDDEN
  return (
    <InsightsPage title="Budget" note={sources ? undefined : `Trillion rial (T), ${DATES.find((d) => d.value === date).label.toLowerCase()}`} className="bu-page"
      switcher={<WordSwitch label="View" options={seesSources ? [...VIEWS, SOURCES] : VIEWS} value={view} onChange={setView} />}
      filters={sources && (
        <>
          <SelectField label="Price date" options={DATES} value={date} onChange={setDate} changed={date !== 'onair'} />
          <SelectField label="Price of the sites that move to the next year" options={MOVED} value={moved} onChange={setMoved} changed={moved !== 'new'} />
        </>
      )}
      onExport={mayExport ? () => save('/budget/export.xlsx', params, 'UEP_budget.xlsx') : undefined} exporting={busy}>
      {sources && <Sources toCheck={data?.to_check ?? []} onChanged={reload} />}
      {!sources && denied && <p className="ik-card bu-missing">{detailMessage(error)}</p>}
      {!sources && error && !denied && <InsightsFailed onRetry={reload} what="The budget" />}
      {!sources && !error && !data && <Bones />}
      {!sources && !error && data && (data.ready ? <Figures data={data} view={view} /> : <Missing names={data.missing} onSources={seesSources ? () => setView(SOURCES.value) : undefined} />)}
    </InsightsPage>
  )
}

/** The page's own layout in grey, while the first numbers load. */
function Bones() {
  const bone = (area) => <div key={area} className={`ik-card ik-bones is-${area}`}><i /><i /></div>
  return (
    <>
      <div className="ik-totals is-bones">{['lead-1', 'lead-2', 'group'].map(bone)}</div>
      <div className="bu-board">{['years', 'held'].map(bone)}</div>
      <p className="sr-only" role="status">Loading the budget</p>
    </>
  )
}

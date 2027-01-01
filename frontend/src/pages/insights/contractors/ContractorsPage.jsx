import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import InsightsPage from '../../../components/insights-kit/InsightsPage'
import { InsightsFailed } from '../../../components/insights-kit/PageStates'
import SelectField from '../../../components/insights-kit/SelectField'
import WordSwitch from '../../../components/insights-kit/WordSwitch'
import { useFetch } from '../../drivetest/dashboard/hooks'
import ContractorAnswer from './ContractorAnswer'
import LateCard from './LateCard'
import LateDrawer from './LateDrawer'
import MonthCard from './MonthCard'
import ProgressCard from './ProgressCard'
import { STEPS, VIEWS, chosenId, nameOf, readView, writeView } from './model'
import '../../../styles/contractors.css'

const ALL = 'All contractors'

/**
 * Insights › Contractors (UEP-100): every drive test contractor side by side.
 * Four boxes of one size on each view: drive test, ICT, CRA and both. Figures
 * from `GET /contractor-progress`; for PM, Coordinator and Viewer.
 */
export default function ContractorsPage() {
  const [params, setParams] = useSearchParams()
  const { view, who } = useMemo(() => readView(params), [params])
  const change = (next) => setParams(writeView({ view, who, ...next }))
  const { data, error, reload } = useFetch('/contractor-progress', {})
  const [open, setOpen] = useState(null)
  const chosen = data ? chosenId(data, who) : null
  const options = [{ value: '', label: ALL }, ...(data?.contractors ?? []).map((c) => ({ value: String(c.id), label: c.name }))]

  return (
    <InsightsPage
      title="Contractors"
      className="is-calm is-full cp-page"
      switcher={<WordSwitch label="View" options={VIEWS} value={view} onChange={(value) => change({ view: value })} sliding />}
      filters={<SelectField label="Contractor" options={options} value={chosen == null ? '' : String(chosen)} changed={chosen != null} onChange={(value) => change({ who: value })} />}
    >
      {error && <InsightsFailed error={error} what="Contractors" onRetry={reload} />}
      {!error && !data && <Bones />}
      {!error && data && (data.contractors.length === 0
        ? <section className="ik-card cp-empty" aria-label="Contractors"><b>No contractor work yet</b><span>A drive test contractor appears here once a site on air is theirs.</span></section>
        : (
          <>
            <ContractorAnswer data={data} view={view} chosen={chosen} />
            <div className="cp-board">
            {STEPS.map((step) => {
              if (view === 'late') return <LateCard key={step.key} data={data} step={step} chosen={chosen} onOpen={(key, id) => setOpen({ key, id })} />
              if (view === 'monthly') return <MonthCard key={step.key} data={data} step={step} chosen={chosen} name={chosen == null ? ALL : nameOf(data, chosen)} />
              return <ProgressCard onChoose={(id) => change({ who: id === chosen ? '' : String(id) })} key={step.key} data={data} step={step} chosen={chosen} />
            })}
            </div>
          </>
        ))}
      {data && open && <LateDrawer data={data} step={STEPS.find((s) => s.key === open.key)} id={open.id} onClose={() => setOpen(null)} />}
    </InsightsPage>
  )
}

function Bones() {
  return (
    <>
      <div className="cp-board">{STEPS.map((s) => <div key={s.key} className="ik-card ik-bones"><i /><i /></div>)}</div>
      <p className="sr-only" role="status">Loading Contractors</p>
    </>
  )
}

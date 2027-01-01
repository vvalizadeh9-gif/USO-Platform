import { useMemo, useState } from 'react'
import api from '../../api/client'
import Icon from '../../components/Icon'
import InsightsPage from '../../components/insights-kit/InsightsPage'
import { InsightsFailed } from '../../components/insights-kit/PageStates'
import SelectField from '../../components/insights-kit/SelectField'
import WordSwitch from '../../components/insights-kit/WordSwitch'
import { useToast } from '../../context/ToastContext'
import { saveBlob } from '../../lib/download'
import { useFetch } from '../drivetest/dashboard/hooks'
import DueCard from './DueCard'
import JobDrawer from './JobDrawer'
import RepeatsCard from './RepeatsCard'
import SiteCheck from './SiteCheck'
import TermsCard from './TermsCard'
import { KINDS, billion, dayText, isReady, listsOf, monthName, monthsOf, priced, sheetsOf, sumOf } from './model'
import '../../styles/po.css'

const VIEWS = [{ value: 'month', label: 'Month' }, { value: 'site', label: 'Check a site' }, { value: 'twice', label: 'Ordered twice' }]

/** The month in one line: everything to issue, and its four groups, which filter the list. */
function Totals({ jobs, kind, onKind }) {
  const card = (key, name, hint, own) => {
    const ready = own.filter(isReady).length, open = own.length - ready
    return (
      <button key={key ?? 'all'} type="button" className={`po-total${key ? '' : ' is-all'}`} aria-pressed={kind === key} onClick={() => onKind(key)}>
        <b>{name}</b>
        <span><strong>{billion(sumOf(own))}</strong> bn rial</span>
        <small>{own.length === 0 ? 'Nothing due' : `${own.length} ${own.length === 1 ? 'PO' : 'POs'}${open ? `, ${open} to complete` : ''}`}</small>
        <em>{hint}</em>
      </button>
    )
  }
  return (
    <section className="ik-card po-totals" aria-label="Totals">
      {card(null, 'To issue', 'All groups', jobs)}
      {KINDS.map((k) => card(k.key, k.name, k.hint, jobs.filter((j) => j.kind === k.key)))}
    </section>
  )
}

function Month({ data, jobs, month, terms, onTerm, onTower, onExport, exporting }) {
  const lists = useMemo(() => listsOf(jobs, month), [jobs, month])
  const [list, setList] = useState('due')
  const [kind, setKind] = useState(null)
  const [open, setOpen] = useState(null)
  const shown = lists[list].filter((j) => !kind || j.kind === kind)
  const opened = jobs.find((j) => j.key === open)
  return (
    <>
      <Totals jobs={list === 'issued' ? lists.due : lists[list]} kind={kind} onKind={(key) => setKind(key === kind ? null : key)} />
      <div className="po-board">
        <DueCard jobs={shown} lists={lists} list={list} onList={setList} month={monthName(month)} towers={Object.keys(data.towers)} onTower={onTower} onOpen={setOpen}
          tools={list !== 'issued' && (
            <button type="button" className="ik-main-button" disabled={!shown.some(isReady)} aria-busy={exporting} onClick={() => onExport(shown)}>
              <Icon name="download" size={16} />Export {shown.filter(isReady).length} POs
            </button>
          )} />
        <TermsCard jobs={lists[list]} terms={terms} bonus={data.bonus} onTerm={onTerm} />
      </div>
      {opened && <JobDrawer job={opened} data={data} onClose={() => setOpen(null)} />}
    </>
  )
}

/**
 * PO calculation: what is due for a PO in a month, at what price, and what IFS
 * already has. Figures from `GET /po`; the contractor's category and advance
 * payment are chosen here, and every amount follows at once.
 */
export default function PoPage() {
  const { data, error, reload } = useFetch('/po', {})
  const toast = useToast()
  const [view, setView] = useState('month')
  const [picked, setPicked] = useState(null)
  const [changed, setChanged] = useState({})
  const [towers, setTowers] = useState({})
  const [exporting, setExporting] = useState(false)
  const terms = useMemo(() => {
    const all = { ...data?.terms }
    for (const [name, term] of Object.entries(changed)) all[name] = { ...all[name], ...term }
    return all
  }, [data, changed])
  const jobs = useMemo(() => (data ? data.jobs.map((job) => priced(job, { terms, towers, data })) : []), [data, terms, towers])
  const months = useMemo(() => monthsOf(jobs), [jobs])
  const month = picked ?? months[0]

  const exportJobs = async (list) => {
    setExporting(true)
    try {
      const { data: blob } = await api.post('/po/export.xlsx', { sheets: sheetsOf(list, data.paid) }, { responseType: 'blob' })
      saveBlob(blob, `UEP_PO_${monthName(month).replace(' ', '_')}.xlsx`)
    } catch {
      toast.error('The Excel file could not be made. Try again.')
    } finally {
      setExporting(false)
    }
  }

  return (
    <InsightsPage title="PO calculation" className="is-calm is-full po-page"
      note={data ? `SMART to ${dayText(data.smart_day)}, IFS to ${dayText(data.ifs_day)}` : 'SMART and IFS'}
      switcher={<WordSwitch label="View" options={VIEWS} value={view} onChange={setView} sliding />}
      filters={view === 'month' && data && (
        <SelectField label="Month" options={months.map((m) => ({ value: String(m), label: monthName(m) }))} value={String(month)} changed={month !== months[0]} onChange={(m) => setPicked(Number(m))} />
      )}>
      {error && <InsightsFailed error={error} what="PO calculation" onRetry={reload} />}
      {!error && !data && <p className="ik-card po-empty" role="status">Loading PO calculation</p>}
      {!error && data && view === 'month' && (
        <Month key={month} data={data} jobs={jobs} month={month} terms={terms} exporting={exporting} onExport={exportJobs}
          onTerm={(name, term) => setChanged((now) => ({ ...now, [name]: { ...now[name], ...term } }))}
          onTower={(site, tower) => setTowers((now) => ({ ...now, [site]: tower }))} />
      )}
      {!error && data && view === 'site' && <SiteCheck data={data} jobs={jobs} />}
      {!error && data && view === 'twice' && <RepeatsCard repeats={data.repeats} />}
    </InsightsPage>
  )
}

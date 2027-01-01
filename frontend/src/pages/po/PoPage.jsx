import { useMemo, useState } from 'react'
import api from '../../api/client'
import InsightsPage from '../../components/insights-kit/InsightsPage'
import { InsightsFailed } from '../../components/insights-kit/PageStates'
import WordSwitch from '../../components/insights-kit/WordSwitch'
import { useToast } from '../../context/ToastContext'
import { saveBlob } from '../../lib/download'
import { useFetch } from '../drivetest/dashboard/hooks'
import CheckTab from './CheckTab'
import ContractorsTab from './ContractorsTab'
import PricesTab from './PricesTab'
import RequestTab from './RequestTab'
import { TEMPLATE, newRow, prepare, pricedRows, rowsFrom, sheetsOf } from './model'
import '../../styles/po.css'

const TABS = [{ value: 'prices', label: 'PO prices' }, { value: 'request', label: 'Request' }, { value: 'check', label: 'IFS check' }, { value: 'contractors', label: 'Contractors' }]
const MOVING = 12

/**
 * The amount of new POs: the price book as a picture, the PMO's request, and the
 * check of the confirmed request against IFS. `GET /po` has the book, the sites
 * of SMART and the orders of IFS, so every amount is made here at once.
 */
export default function PoPage() {
  const { data: raw, error, reload } = useFetch('/po', {})
  const toast = useToast()
  const [tab, setTab] = useState('prices')
  const [moved, setMoved] = useState(false)
  const [changed, setChanged] = useState({})
  const [lines, setLines] = useState([])
  const [fresh, setFresh] = useState(new Map())
  const [confirmed, setConfirmed] = useState(false)
  const [exporting, setExporting] = useState(false)
  const data = useMemo(() => (raw ? prepare(raw) : null), [raw])
  const contractors = useMemo(() => {
    const all = { ...data?.contractors }
    for (const [name, term] of Object.entries(changed)) all[name] = { category: null, bonus: false, ...all[name], ...term }
    return all
  }, [data, changed])
  const rows = useMemo(() => (data ? pricedRows(lines, data, contractors) : []), [data, lines, contractors])

  // The first tab arrives with the page; only a later one arrives by itself.
  const go = (next) => { setTab(next); setMoved(true) }
  // Any change opens the request again: what was confirmed is what gets checked.
  const edit = (next) => { setLines(next); setConfirmed(false) }
  const setTerms = (terms) => {
    setChanged((now) => ({ ...now, ...Object.fromEntries(Object.entries(terms).map(([name, term]) => [name, { ...now[name], ...term }])) }))
    setConfirmed(false)
  }
  const add = (given) => {
    const made = given.map((g) => newRow(g, { ...data, contractors }))
    setFresh(new Map(made.map((r, i) => [r.id, Math.min(i, MOVING)])))
    edit((now) => [...made, ...now])
  }
  const addFile = async (file) => {
    try {
      const body = new FormData()
      body.append('file', file)
      const { data: read } = await api.post('/po/read', body)
      const found = rowsFrom(read.rows.map((r) => r.join('\t')).join('\n'), { ...data, contractors })
      if (found.length) add(found)
      else toast.error('No site ID was found in this file.')
    } catch {
      toast.error('This file could not be read. Try an .xlsx or .csv file.')
    }
  }
  const save = async (sheets, name) => {
    setExporting(true)
    try {
      const { data: blob } = await api.post('/po/export.xlsx', { sheets }, { responseType: 'blob' })
      saveBlob(blob, name)
    } catch {
      toast.error('The Excel file could not be made. Try again.')
    } finally {
      setExporting(false)
    }
  }

  return (
    <InsightsPage title="PO calculation" className="is-calm is-full po-page" note={data ? `Price book ${data.year}, in IRR` : 'In IRR'}
      switcher={<WordSwitch label="Step" options={TABS} value={tab} onChange={go} sliding />}>
      {error && <InsightsFailed error={error} what="PO calculation" onRetry={reload} />}
      {!error && !data && <p className="ik-card po-empty" role="status">Loading PO calculation</p>}
      {!error && data && (
        <div key={tab} className={`po-tab is-${tab}${moved ? ' is-next' : ''}`}>
          {tab === 'prices' && <PricesTab data={data} />}
          {tab === 'request' && (
            <RequestTab data={data} rows={rows} contractors={contractors} fresh={fresh} confirmed={confirmed} onAdd={add} onFile={addFile} onTemplate={() => save(TEMPLATE, 'UEP_PO_request.xlsx')}
              onChange={(id, more) => edit((now) => now.map((r) => (r.id === id ? { ...r, ...more } : r)))} onRemove={(id) => edit((now) => now.filter((r) => r.id !== id))} onClear={() => edit([])}
              onCategory={(name, category) => setTerms({ [name]: { category } })} onConfirm={() => { setFresh(new Map()); setConfirmed(true); go('check') }} />
          )}
          {tab === 'check' && <CheckTab data={data} rows={rows} confirmed={confirmed} exporting={exporting} onExport={(list) => save(sheetsOf(list, data), 'UEP_new_POs.xlsx')} onRest={(id, type) => setLines((now) => now.map((r) => (r.id === id ? { ...r, type } : r)))} onBack={() => go('request')} />}
          {tab === 'contractors' && <ContractorsTab data={data} contractors={contractors} onTerms={setTerms} />}
        </div>
      )}
    </InsightsPage>
  )
}

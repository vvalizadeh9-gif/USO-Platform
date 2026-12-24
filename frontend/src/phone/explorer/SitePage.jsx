import { useParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { FEATURE, can } from '../../lib/access'
import { plural } from '../../pages/explorer/explorerModel'
import { lastListSearch } from '../../pages/explorer/listModel'
import { Words } from '../kit/Controls'
import { BarHead, RoundButton } from '../kit/Heads'
import { changed, useGoBack, useLayers, useSearch } from '../shell/history'
import { useKeptScroll } from '../shell/memory'
import Screen from '../shell/Screen'
import { Empty, Loaded } from '../shell/States'
import { useRead } from '../shell/useRead'
import NoAccess from '../NoAccess'
import HistoryPart from './HistoryPart'
import JourneyPart from './JourneyPart'
import LetterScreen from './LetterScreen'
import VillagesPart from './VillagesPart'

const PARTS = [{ value: 'journey', label: 'Journey', Part: JourneyPart }, { value: 'villages', label: 'Villages', Part: VillagesPart }, { value: 'history', label: 'History', Part: HistoryPart }]

function Body({ record, part, village, onPart }) {
  const { Part } = PARTS.find(({ value }) => value === part)
  const { openView } = useLayers(), scroll = useKeptScroll('site')
  return (
    <div className="pn-body is-still" {...scroll} tabIndex={0} role="group" aria-label={part}>
      <Part record={record} village={village} onLetter={(letter) => openView({ name: 'letter', letter })}
        onHistory={(code) => onPart({ page: 'history', village: code })} />
    </div>
  )
}

function Site({ siteId }) {
  const { user } = useAuth(), { openSheet, view } = useLayers()
  const [params, write] = useSearch(), back = useGoBack(`/explorer${lastListSearch()}`)
  const read = useRead(`/explorer/sites/${encodeURIComponent(siteId)}`)
  const part = PARTS.find(({ value }) => value === params.get('page'))?.value ?? 'journey'
  const code = read.error?.response?.status
  if (code === 403) return <NoAccess />
  const record = read.data, title = record?.site_code || `Site ${siteId}`
  if (record && view?.name === 'letter') return <LetterScreen record={record} view={view} />
  const file = record && { title, note: `This site and its ${plural(record.villages.length, 'village')}`, name: 'explorer_site.xlsx', path: '/explorer/sites/export', params: { ids: [record.id] } }
  const head = (
    <BarHead title={title} onBack={back}>
      {file && can(user, FEATURE.EXPORTS) && <RoundButton line="download" label="Export this site" onClick={() => openSheet({ name: 'export', file })} />}
    </BarHead>
  )
  return (
    <Screen isDeep title={title} head={head}>
      <div className="pn-pads"><Words label="Part of the site" options={PARTS} value={part} onChange={(page) => write(changed(params, { page: page === 'journey' ? null : page, village: null }))} /></div>
      {code === 404
        ? <Empty title="Site not found">It does not exist, or it is not one you can see.</Empty>
        : <Loaded read={read} shape="site">{(data) => <Body record={data} part={part} village={params.get('village')} onPart={(changes) => write(changed(params, changes), { push: true })} />}</Loaded>}
    </Screen>
  )
}

/** One site: where it is, its villages and who did what (UEP-93). */
export default function SitePage() {
  const { workItemId } = useParams()
  return <Site key={workItemId} siteId={workItemId} />
}

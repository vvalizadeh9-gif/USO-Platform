import { Navigate } from 'react-router-dom'
import { fmtCount } from '../../../components/insights-kit/format'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE, can } from '../../../lib/access'
import { canSeeMojri } from '../../../lib/roles'
import { shamsiDayLabelEn } from '../../../lib/shamsi'
import {
  GAPS, GROUPINGS, cardsFor, holdersOf, lensOf, notTested, partsOf, shareText, squareSize, sumOf, sumWarning, villageLine, villages, whyNobody,
} from '../../../pages/insights/gaps/model'
import Squares from '../../../pages/insights/gaps/Squares'
import { Pick } from '../../kit/Controls'
import { Lines, Press } from '../../kit/Figures'
import { BarHead } from '../../kit/Heads'
import Run from '../../kit/Run'
import { TONE } from '../../kit/tones'
import { VillagesList } from '../../lists/Details'
import ExportButton from '../../lists/ExportButton'
import { changed, useGoBack, useLayers, useSearch } from '../../shell/history'
import Screen from '../../shell/Screen'
import { Empty, Loaded } from '../../shell/States'
import { useRead } from '../../shell/useRead'
import Report from '../shared/Report'

const PATH = '/reports/gaps'
const LABELS = { waiting: 'Waiting', one: 'One side', mojri: 'Mojri' }
const ROWS = 5
const fileOf = (title, params) => ({ title, name: 'UEP-Lifecycle-gaps-villages.xlsx', path: '/gaps/villages.xlsx', params })

/** One gap: its number, its share, and its squares. */
function Gap({ gapKey, data, size, onOpen }) {
  const { name, base: baseName, rest, mojri } = GAPS[gapKey], figure = data.gaps[gapKey], { count, base, needs_look: unclear } = figure
  const untested = mojri ? notTested(gapKey, data.gaps) : 0
  return (
    <Press className="pn-gap" onPress={count > 0 ? onOpen : undefined}>
      <span>{name}</span>
      <b>{fmtCount(count)}<small>{shareText(count, base)} of {mojri && 'all '}{fmtCount(base)} {baseName}</small></b>
      <Squares parts={partsOf(gapKey, figure)} size={size} rows={ROWS} lit={-1} />
      <small>{[`${rest} ${fmtCount(base - count)}`, untested > 0 && `${fmtCount(untested)} not drive-tested`, unclear > 0 && `${fmtCount(unclear)} unclear in file`].filter(Boolean).join(', ')}</small>
    </Press>
  )
}

function GapsCard({ card, data, size, onOpen }) {
  const imported = data.last_mojri_import
  if (card.mojri && !imported) return <div className="pn-fit"><section className="pn-card pn-grow is-middle"><Empty title="No Mojri import yet">The check appears after the first import, on the computer.</Empty></section></div>
  return (
    <div className="pn-fit">
      {card.gaps.map((key) => <Gap key={key} gapKey={key} data={data} size={size} onOpen={() => onOpen(key)} />)}
      <p className="pn-hint">One square is {villages(size)}. {fmtCount(data.totals.eligible)} drive-tested villages{card.mojri && `, import of ${shamsiDayLabelEn(imported)}`}.</p>
    </div>
  )
}

/** Who holds one gap, by four groupings; a holder opens its villages. */
function Holders({ gapKey, read, lens, onLens }) {
  const { user } = useAuth(), back = useGoBack(PATH), { openView } = useLayers(), { title, mojri } = GAPS[gapKey]
  const rowOf = (data) => (row) => ({
    key: row.name, name: row.name, note: whyNobody(row.attribution, data.data_quality?.unmapped_provinces) || undefined, n: row.count, tone: TONE.bad,
    onPress: () => openView({ name: 'villages', gap: gapKey, lens: data.lens, holder: row.name }),
  })
  const selection = { gap: gapKey }
  return (
    <Screen isDeep title={title} head={<BarHead title={title} onBack={back} />} foot={can(user, FEATURE.EXPORTS) && read.data && <ExportButton file={{ note: villages(read.data.gaps[gapKey].count), ...fileOf(title, selection) }} />}>
      <div className="pn-tools pn-pads"><Pick label="Group by" options={GROUPINGS} value={lens} onChange={onLens} /></div>
      <Loaded read={read}>
        {(data) => {
          const rows = data.rows[gapKey], sum = sumOf(rows), warning = sumWarning(sum, data.gaps[gapKey].count)
          return (
            <div className="pn-fit">
              <section className="pn-card pn-grow is-long">
                <p className="pn-lead">{villages(data.gaps[gapKey].count)}{mojri && ', drive-tested or not'}</p>
                <Run label="Holders" isBusy={!read.fresh}><Lines label="Who holds them" rows={holdersOf(rows).map(rowOf(data))} /></Run>
                <p className="pn-sum"><span>Total</span><b>{fmtCount(sum)}</b></p>
                {warning && <p className="pn-notice is-bad" role="alert">{warning}</p>}
              </section>
            </div>
          )
        }}
      </Loaded>
    </Screen>
  )
}

/** Lifecycle gaps on a phone: where villages are stuck between the drive test
 * and the two approvals, two gaps on a page. */
export default function GapsReport() {
  const { user } = useAuth(), [params, write] = useSearch(), { view, openView } = useLayers()
  const lens = lensOf(params.get('lens')), read = useRead('/gaps/overview', { lens }), { data } = read
  if (params.get('tab') === 'map') return <Navigate to="/reports/map" replace />
  if (view?.name === 'holders') return <Holders gapKey={view.gap} read={read} lens={lens} onLens={(next) => write(changed(params, { lens: next }))} />
  if (view?.name === 'villages') {
    const selection = { gap: view.gap, lens: view.lens, key: view.holder }, about = { gapKey: view.gap, lens: view.lens, mayOpenSites: can(user, FEATURE.EXPLORER) }
    return <VillagesList title={view.holder} parent={PATH} path="/gaps/villages" params={selection} describe={(village) => villageLine(village, about)} file={fileOf(`${GAPS[view.gap].title}, ${view.holder}`, selection)} />
  }
  const cards = cardsFor(canSeeMojri(user))
  const size = data ? squareSize(cards.flatMap((card) => card.gaps.map((key) => data.gaps[key]).filter(Boolean))) : 1
  const pages = cards.map((card) => ({
    key: card.key, label: LABELS[card.key], draw: () => <Loaded read={read}>{() => <GapsCard card={card} data={data} size={size} onOpen={(gap) => openView({ name: 'holders', gap })} />}</Loaded>,
  }))
  return <Report title="Lifecycle gaps" pages={pages} file={{ title: 'Lifecycle gaps', note: 'Every gap by holder', name: 'UEP-Lifecycle-gaps.xlsx', path: '/gaps/export.xlsx' }} />
}

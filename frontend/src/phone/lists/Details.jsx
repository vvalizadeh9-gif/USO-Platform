import { useAuth } from '../../context/AuthContext'
import { FEATURE, can } from '../../lib/access'
import { fmtCount } from '../../components/insights-kit/format'
import { provinceName } from '../../lib/provinceNames'
import { BarHead } from '../kit/Heads'
import { CardHead, Lines } from '../kit/Figures'
import { TONE } from '../kit/tones'
import { useGoBack } from '../shell/history'
import { useKeptScroll } from '../shell/memory'
import Screen from '../shell/Screen'
import { Loaded } from '../shell/States'
import ExportButton from './ExportButton'
import List from './List'
import { usePages } from './usePages'

const shareOf = (n, total) => `${total ? Math.round((n / total) * 100) : 0}%`

/** One way to cut the figure; a row opens that part. */
function Section({ section: { title, rows, onOpen } }) {
  const total = rows.reduce((sum, row) => sum + row.n, 0)
  return (
    <section className="pn-card">
      <CardHead title={title} />
      <Lines label={title} rows={rows.map((row) => ({ key: row.key, name: row.name, n: row.n, tone: TONE.air, more: shareOf(row.n, total), onPress: onOpen && (() => onOpen(row)) }))} />
    </section>
  )
}

/**
 * What is behind one number: its size, the ways to cut it, the way to its list
 * and its file. The same selection as the panel of the computer.
 * @param {{ path: string[], parent: string, read: object, sizeOf: (data: any) => string, noteOf?: (data: any) => string, topOf?: (data: any) => React.ReactNode,
 *   sectionsOf: (data: any) => { key: string, title: string, rows: { key: string, name: string, n: number }[], onOpen?: (row: object) => void }[],
 *   onList?: () => void, file?: import('../shell/ExportSheet').ExportFile }} props
 *   path: the steps to here, the last one is the title. topOf: what stands above the sections.
 */
export default function Details({ path, parent, read, sizeOf, noteOf, topOf, sectionsOf, onList, file }) {
  const { user } = useAuth(), back = useGoBack(parent), scroll = useKeptScroll('details')
  const title = path.at(-1), way = path.slice(0, -1).join(', ')
  const shown = read.fresh ? read : { ...read, data: null }
  const mayExport = file && can(user, FEATURE.EXPORTS)
  const foot = read.fresh && (onList || mayExport) && (
    <div className="pn-pair">
      {onList && <button type="button" className="pn-second" onClick={onList}>See the list</button>}
      {mayExport && <ExportButton file={{ title, note: sizeOf(read.data), ...file }} />}
    </div>
  )
  return (
    <Screen isDeep title={title} head={<BarHead title={title} onBack={back} />} foot={foot}>
      <Loaded read={shown} shape="report">
        {(data) => {
          const sections = sectionsOf(data), note = noteOf?.(data)
          return (
            <div className="pn-body pn-details" {...scroll} tabIndex={0} role="group" aria-label={title}>
              <p className="pn-lead">{way && <>{way}<br /></>}<b>{sizeOf(data)}</b></p>
              {note && <p className="pn-hint">{note}</p>}
              {topOf?.(data)}
              {sections.map((section) => <Section key={section.key} section={section} />)}
              {!sections.length && <p className="pn-hint">Nothing more to break down.</p>}
            </div>
          )
        }}
      </Loaded>
    </Screen>
  )
}

const waited = (days) => (days == null ? '' : `${fmtCount(days)} ${days === 1 ? 'day' : 'days'}`)

/**
 * The villages of a selection, from the endpoint and the row reader of the
 * computer's panel (insights-kit/VillageList).
 * @param {{ title: string, parent: string, path: string, params: object, describe: (village: object) => object, file?: object }} props
 */
export function VillagesList({ title, parent, path, params, describe, file }) {
  const { user } = useAuth(), back = useGoBack(parent)
  const list = usePages({ path, params, by: 'offset', size: 100 })
  const rowOf = (village) => {
    const { code, site, days, note, place = provinceName(village.province), aside = waited(days), to } = describe(village)
    return {
      key: village.id, title: village.village_name || 'No name', mark: 'none', end: aside, to,
      note: [code || 'No village ID', site, place, note].filter(Boolean).join(' · '),
    }
  }
  const count = `${fmtCount(list.total)} ${list.total === 1 ? 'village' : 'villages'}`
  return (
    <Screen isDeep title={title} head={<BarHead title={title} onBack={back} />}
      foot={file && can(user, FEATURE.EXPORTS) && list.total > 0 && <ExportButton file={{ title, note: count, ...file }} count={list.total} unit="villages" />}>
      <p className="pn-pads pn-lead" role="status">{list.data ? count : ' '}</p>
      <List list={list} label={title} rowOf={rowOf} empty="No villages." />
    </Screen>
  )
}

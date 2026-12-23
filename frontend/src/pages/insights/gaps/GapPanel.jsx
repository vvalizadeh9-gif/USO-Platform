import { useEffect, useRef, useState } from 'react'
import DetailsDrawer from '../../../components/insights-kit/DetailsDrawer'
import Glyph from '../../../components/insights-kit/Glyph'
import VillageList from '../../../components/insights-kit/VillageList'
import WordSwitch from '../../../components/insights-kit/WordSwitch'
import Icon from '../../../components/Icon'
import { fmtCount } from '../../../components/insights-kit/format'
import { siteRecordPath } from '../../../lib/explorerLinks'
import { provinceName } from '../../../lib/provinceNames'
import { GAPS, GROUPINGS, holdersOf, stateOf, sumOf, sumWarning, villages, whyNobody } from './model'

/** The opened holder, and the row to go back to when it closes. */
function useHolder() {
  const [holder, setHolder] = useState(null)
  const rowsRef = useRef(null)
  const cameFrom = useRef(null)
  useEffect(() => {
    if (holder || !cameFrom.current) return
    const { name } = cameFrom.current
    cameFrom.current = null
    const row = [...(rowsRef.current?.querySelectorAll('button') ?? [])].find((el) => el.dataset.holder === name)
    row?.focus()
  }, [holder])
  const back = () => {
    cameFrom.current = holder
    setHolder(null)
  }
  return { holder, open: setHolder, back, rowsRef }
}

/**
 * Who holds one gap, by four groupings, and then the villages of one holder.
 *
 * @param {{ gapKey: string, overview: { data: object, error: object, reload: () => void }, lens: string,
 *   onLens: (lens: string) => void, mayOpenSites: boolean, onExport?: (params: object) => void,
 *   exporting: boolean, onClose: () => void }} props
 *   overview: still the last grouping's answer while the next one loads.
 */
export default function GapPanel({ gapKey, overview, lens, onLens, mayOpenSites, onExport, exporting, onClose }) {
  const { data, error, reload } = overview
  const { title, mojri } = GAPS[gapKey]
  const { count } = data.gaps[gapKey]
  const { holder, open, back, rowsRef } = useHolder()
  const [moved, setMoved] = useState('')
  const selection = { gap: gapKey, ...(holder && { lens: data.lens, key: holder.name }) }
  const rows = data.rows[gapKey]

  const openHolder = (row) => {
    setMoved(' is-deeper')
    open(row)
  }
  const goBack = () => {
    setMoved(' is-back')
    back()
  }
  const tabs = <div className={`gaps-tabs${moved}`}><WordSwitch small sliding label="Group by" options={GROUPINGS} value={lens} onChange={onLens} /></div>
  return (
    <DetailsDrawer
      bySide
      path={[{ key: holder ? `holder:${holder.name}` : gapKey, name: holder?.name ?? title }]}
      summary={holder
        ? <>{title}: <b>{villages(holder.count)}</b></>
        : <><b>{villages(count)}</b>{mojri && ', drive-tested or not'}</>}
      onClose={onClose}
      onBack={holder ? goBack : undefined}
      top={!holder && tabs}
      bottom={!holder && <Total rows={rows} count={count} moved={moved} />}
      footer={onExport && (
        <button type="button" className="ik-second-button" aria-busy={exporting} onClick={exporting ? undefined : () => onExport(selection)}>
          <Icon name="download" size={20} />{exporting ? 'Preparing' : 'Export villages'}
        </button>
      )}
    >
      <div key={holder?.name ?? ''} ref={rowsRef} className={`gaps-view${moved}`}>
        {holder
          ? <Villages gapKey={gapKey} selection={selection} why={whyNobody(holder.attribution, data.data_quality?.unmapped_provinces)} mayOpenSites={mayOpenSites} />
          : (
            <>
              {error && <p role="alert">Could not load this grouping. <button type="button" className="ik-second-button" onClick={reload}>Try again</button></p>}
              <Holders rows={holdersOf(rows)} unmapped={data.data_quality?.unmapped_provinces} busy={!error && data.lens !== lens} onOpen={openHolder} />
            </>
          )}
      </div>
    </DetailsDrawer>
  )
}

/** Keyed by place, so a bar grows from the last grouping's length. */
function Holders({ rows, unmapped, busy, onOpen }) {
  const most = Math.max(1, ...rows.map((row) => row.count))
  return (
    <ul className="gaps-holders" aria-label="Who holds them" aria-busy={busy}>
      {rows.map((row, i) => {
        const why = whyNobody(row.attribution, unmapped)
        return (
          <li key={i}>
            <button type="button" data-holder={row.name} disabled={busy} onClick={() => onOpen(row)}>
              <span><span dir="auto">{row.name}</span>{why && <small>{why}</small>}</span>
              <u aria-hidden="true"><i style={{ width: `${Math.max(2, (row.count / most) * 100)}%`, '--i': Math.min(i, 12) }} /></u>
              <b>{fmtCount(row.count)}</b>
              <Glyph name="chevron" size={16} />
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function Total({ rows, count, moved }) {
  const sum = sumOf(rows)
  const warning = sumWarning(sum, count)
  return (
    <div className={`gaps-total${moved}`}>
      <p><span>Total</span><b>{fmtCount(sum)}</b></p>
      {warning && <p role="alert">{warning}</p>}
    </div>
  )
}

function Villages({ gapKey, selection, why, mayOpenSites }) {
  const describe = (village) => ({
    code: village.village_code,
    site: `Site ${village.site_code}`,
    place: selection.lens === 'province' ? village.contractor : provinceName(village.province),
    aside: stateOf(gapKey, village),
    to: mayOpenSites ? siteRecordPath(village.work_item_id, village.village_code) : undefined,
  })
  return (
    <>
      {why && <p className="ik-quiet">{why}</p>}
      <VillageList path="/gaps/villages" params={selection} describe={describe} />
    </>
  )
}

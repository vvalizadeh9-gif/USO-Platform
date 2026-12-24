import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE, can } from '../../../lib/access'
import { BandHead, RoundButton } from '../../kit/Heads'
import Filters, { FilterButton } from '../../lists/Filters'
import { changed, useGoBack, useLayers, useSearch } from '../../shell/history'
import Screen from '../../shell/Screen'
import { useSwipe } from './useSwipe'

const KEYS = { ArrowRight: 1, ArrowLeft: -1 }

/** The open page of a report is in the address (`?page=`), each an entry of its
 * own. A link of the computer opens the page that has what it names. */
function usePageOf(pages, start) {
  const [params, write] = useSearch(), page = params.get('page') ?? start
  const at = Math.max(0, pages.findIndex(({ key }) => key === page))
  const turn = (next) => next !== at && write(changed(params, { page: pages[next].key }), { push: true })
  return [at, turn]
}

/** The names of the pages: arrow keys and a press go to one. */
function PageNames({ title, pages, at, onTurn }) {
  const tabs = useRef([])
  // With large text the names do not all fit: the open one is in sight.
  useEffect(() => { tabs.current[at]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }) }, [at])
  const onKeyDown = (event) => {
    const next = (at + (KEYS[event.key] ?? 0) + pages.length) % pages.length
    if (next === at) return
    event.preventDefault()
    onTurn(next)
    tabs.current[next].focus()
  }
  return (
    <div className="pn-pages" role="tablist" aria-label={`Pages of ${title}`} onKeyDown={onKeyDown}>
      {pages.map(({ key, label }, i) => (
        <button key={key} ref={(tab) => { tabs.current[i] = tab }} type="button" role="tab" id={`pn-tab-${key}`} aria-controls={`pn-page-${key}`}
          aria-selected={i === at} tabIndex={i === at ? 0 : -1} onClick={() => onTurn(i)}>{label}</button>
      ))}
    </div>
  )
}

/** The open page and the next one are drawn, and those already seen stay. */
function useDrawn(at) {
  const [seen, setSeen] = useState(() => new Set([at]))
  useEffect(() => setSeen((old) => new Set([...old, at, at + 1])), [at])
  return (i) => i === at || seen.has(i)
}

/** Pages side by side; one swipe goes to the next. */
function Pager({ pages, at, onTurn }) {
  const { frame, drag } = useSwipe({ at, count: pages.length, onTurn }), isDrawn = useDrawn(at)
  return (
    <div ref={frame} className="pn-frame">
      <div className={`pn-pager${drag == null ? '' : ' is-held'}`} style={{ '--at': at, '--drag': `${drag ?? 0}px` }}>
        {pages.map(({ key, draw }, i) => (
          <section key={key} id={`pn-page-${key}`} className="pn-panel" role="tabpanel" aria-labelledby={`pn-tab-${key}`} {...(i !== at && { inert: '' })}>
            {isDrawn(i) && draw()}
          </section>
        ))}
      </div>
    </div>
  )
}

/** The band of a report, with the filters and the export of all of it. */
function ReportHead({ title, pages, at, onTurn, fields, file, exportSheet }) {
  const { user } = useAuth(), { openSheet } = useLayers(), back = useGoBack('/insights')
  const buttons = (
    <>
      {fields?.length > 0 && <FilterButton fields={fields} />}
      {(file || exportSheet) && can(user, FEATURE.EXPORTS) && <RoundButton line="download" label="Export" onClick={() => openSheet(exportSheet ? { name: exportSheet } : { name: 'export', file })} />}
    </>
  )
  return <BandHead title={title} isReport onBack={back} buttons={buttons}><PageNames title={title} pages={pages} at={at} onTurn={onTurn} /></BandHead>
}

/**
 * One report: its pages, filters and file. All of it fits the screen; only
 * lists scroll.
 * @param {{ title: string, pages: { key: string, label: string, draw: () => React.ReactNode }[],
 *   fields?: import('../../lists/Filters').Field[], onFields?: (changes: Record<string, string>) => void,
 *   file?: import('../../shell/ExportSheet').ExportFile, start?: string, switcher?: React.ReactNode, exportSheet?: string, children?: React.ReactNode }} props
 *   start: the page of an address that names none; switcher: a choice that every page follows; children: sheets of its own,
 *   exportSheet: the name of the one that exports, instead of `file`.
 */
export default function Report({ title, pages, fields = [], onFields, file, exportSheet, start, switcher, children }) {
  const [at, onTurn] = usePageOf(pages, start)
  return (
    <Screen title={`${title}, ${pages[at].label}`} head={<ReportHead title={title} pages={pages} at={at} onTurn={onTurn} fields={fields} file={file} exportSheet={exportSheet} />}>
      {switcher && <div className="pn-switch">{switcher}</div>}
      <Pager pages={pages} at={at} onTurn={onTurn} />
      <Filters fields={fields} onChange={onFields} />
      {children}
    </Screen>
  )
}

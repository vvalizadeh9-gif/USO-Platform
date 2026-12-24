import { useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Glyph from '../../components/insights-kit/Glyph'
import { Fa } from '../../components/work/parts'
import { siteRecordPath } from '../../lib/explorerLinks'
import { formatNumber } from '../../lib/numbers'
import { provinceName } from '../../lib/provinceNames'
import { lateText, plural, stageMarks, stageName } from './explorerModel'
import { columnsFor, splitMatch, typeLabel } from './listModel'
import VillageTag from './VillageTag'

/** Rows past this one arrive together with it. */
const LAST_IN_TURN = 14
const None = () => <span className="xp-none">—</span>

/** Text with the search word marked. */
function Marked({ text, term }) {
  return splitMatch(text, term).map((p, i) => (p.match ? <mark key={i}>{p.text}</mark> : <span key={i}>{p.text}</span>))
}

/** Six marks: done in ink, the open one yellow, or red when it is late; all
 * green when every village is accepted. Always with the stage in words. */
export function StageCell({ row }) {
  if (!row.stage) return <None />
  const tone = row.stage === 'done' ? ' is-done' : row.stage_late ? ' is-late' : ''
  return (
    <span className={`xp-stage${tone}`}>
      <span className="xp-marks" aria-hidden="true">{stageMarks(row.stage).map((mark, i) => <i key={i} className={mark} />)}</span>
      <b>{stageName(row.stage)}</b>
    </span>
  )
}

/** How long the site has been in its stage, and by how much that is too long. */
function Waiting({ row }) {
  if (row.stage_days == null) return <None />
  return <span className="xp-waiting">{plural(row.stage_days, 'day')}{row.stage_late && <em title={lateText(row.stage_late_days)}>{formatNumber(row.stage_late_days)} late</em>}</span>
}

function VillageCount({ row, open, onToggle }) {
  if (!row.hadaf_villages) return <None />
  return (
    <button type="button" className="xp-many" aria-expanded={open} aria-controls={open ? `xp-villages-${row.id}` : undefined}
      aria-label={`${plural(row.hadaf_villages, 'village')} of ${row.site_code}`} onClick={() => onToggle(row.id)}>
      {formatNumber(row.hadaf_villages)}<Glyph name="chevron" size={16} />
    </button>
  )
}

const isAddTech = (row) => typeLabel(row.type) === 'Add tech'

/** What stands in each column. */
const CELLS = {
  site: ({ row, term }) => (
    <>
      <Link className="xp-site" to={siteRecordPath(row.id, row.village_match?.code)} data-site={row.id}><Marked text={row.site_code} term={term} /></Link>
      {isAddTech(row) && <span className="xp-tag">Add tech</span>}
    </>
  ),
  province: ({ row, term }) => (row.province ? <Marked text={provinceName(row.province)} term={term} /> : <None />),
  villages: (props) => <VillageCount {...props} />,
  tech: ({ row }) => (row.requested_technology.length ? row.requested_technology.join(', ') : <None />),
  dt_contractor: ({ row }) => (row.dt_contractor ? <Fa>{row.dt_contractor.name}</Fa> : <span className="xp-none">Not assigned</span>),
  stage: ({ row }) => <StageCell row={row} />,
  waiting: ({ row }) => <Waiting row={row} />,
}

/** The village the search found, and how many more it found. */
function FoundVillage({ row, term }) {
  const { code, name, more } = row.village_match
  return (
    <>
      <VillageTag to={siteRecordPath(row.id, code)}><Fa><Marked text={name} term={term} /></Fa><small><Marked text={code} term={term} /></small></VillageTag>
      {more > 0 && <span className="xp-none">and {more} more</span>}
    </>
  )
}

function AllVillages({ row, villages }) {
  if (villages?.status === 'error') return <span className="xp-none">The villages did not load.</span>
  if (villages?.status !== 'ready') return <span className="xp-none" aria-busy="true">Loading the villages</span>
  return villages.list.map((v) => <VillageTag key={v.code ?? v.name} village={v} to={siteRecordPath(row.id, v.code)} />)
}

/** Under a row: all its villages when opened, else the one the search found. */
function VillagesRow({ row, term, open, villages, columns }) {
  if (!open && !row.village_match) return null
  return (
    <tr className="xp-under">
      <td />
      <td colSpan={columns}>
        <div className="xp-chips" id={`xp-villages-${row.id}`} role="group" aria-label={`Villages of ${row.site_code}`}>
          {open ? <AllVillages row={row} villages={villages} /> : <FoundVillage row={row} term={term} />}
        </div>
      </td>
    </tr>
  )
}

function Row({ row, index, columns, checked, onSelect, ...cell }) {
  const navigate = useNavigate()
  /** The whole row opens the site; its own controls keep their clicks. */
  const open = (e) => {
    if (e.target.closest('a, button, .xp-pick') || window.getSelection()?.toString()) return
    navigate(siteRecordPath(row.id, row.village_match?.code))
  }
  return (
    <tr className={`xp-row${checked ? ' is-on' : ''}`} style={{ '--at': Math.min(index, LAST_IN_TURN) }} onClick={open}>
      <td className="xp-pick">
        <input type="checkbox" className="xp-check" checked={checked} aria-label={`Select ${row.site_code}`} onChange={(e) => onSelect(row.id, e.target.checked)} />
      </td>
      {columns.map(({ key }) => {
        const Cell = CELLS[key]
        return <td key={key}><Cell row={row} {...cell} /></td>
      })}
    </tr>
  )
}

function HeadCell({ column, sort, dir, onSort }) {
  const way = sort !== column.key ? undefined : dir === 'asc' ? 'ascending' : 'descending'
  return (
    <th scope="col" style={{ width: column.width }} aria-sort={way}>
      {column.isFixed ? column.label : <button type="button" onClick={() => onSort(column.key)}>
        {column.label}<span className={`xp-way${way ? ` is-${way}` : ''}`}><Glyph name="chevron" size={16} /></span>
      </button>}
    </th>
  )
}

/** Tells when the end of the list comes near. */
function useEndInView(ref, scrollRef, onEnd) {
  useEffect(() => {
    if (!ref.current || typeof IntersectionObserver === 'undefined') return undefined
    const observer = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) onEnd() },
      { root: scrollRef.current, rootMargin: '300px' })
    observer.observe(ref.current)
    return () => observer.disconnect()
  })
}

/** Up and Down walk through the sites. */
function walkSites(e) {
  const way = { ArrowDown: 1, ArrowUp: -1 }[e.key]
  if (!way || !e.target.matches('.xp-site')) return
  e.preventDefault()
  const sites = [...e.currentTarget.querySelectorAll('.xp-site')]
  sites[sites.indexOf(e.target) + way]?.focus()
}

/**
 * The table of sites, the only thing on the list that scrolls. The next 50
 * are added at the end, so nothing on screen moves.
 */
export default function SiteTable({ list, state, isContractor, arriving, onSort, selected, onSelect, onSelectAll, expanded, villages, onToggle, scrollRef, onScroll }) {
  const columns = columnsFor(isContractor)
  const endRef = useRef(null)
  useEndInView(endRef, scrollRef, list.loadMore)
  const all = list.items.length > 0 && list.items.every((r) => selected.has(r.id))
  return (
    <div className={`xp-table${arriving ? ' is-arriving' : ''}`} ref={scrollRef} onScroll={onScroll} onKeyDown={walkSites}
      tabIndex={0} role="group" aria-label="Sites, scrolls" aria-busy={list.status === 'loading' || undefined}>
      <table aria-label="Sites">
        <thead>
          <tr>
            <th className="xp-pick"><input type="checkbox" className="xp-check" checked={all} aria-label="Select all loaded sites" onChange={(e) => onSelectAll(e.target.checked)} /></th>
            {columns.map((c) => <HeadCell key={c.key} column={c} sort={state.sort} dir={state.dir} onSort={onSort} />)}
          </tr>
        </thead>
        {list.items.map((row, index) => {
          const open = expanded === row.id
          return (
            <tbody key={row.id}>
              <Row row={row} index={index} columns={columns} term={state.q} open={open} onToggle={onToggle}
                checked={selected.has(row.id)} onSelect={onSelect} />
              <VillagesRow row={row} term={state.q} open={open} villages={villages[row.id]} columns={columns.length} />
            </tbody>
          )
        })}
      </table>
      <div ref={endRef} className="xp-end">
        {list.more && <span role="status">Loading more sites</span>}
        {list.moreError && <button type="button" className="ik-second-button" onClick={list.loadMore}>Load more</button>}
      </div>
    </div>
  )
}

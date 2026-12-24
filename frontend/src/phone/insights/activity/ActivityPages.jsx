import { useState } from 'react'
import { Link } from 'react-router-dom'
import { sortRows } from '../../../components/insights-kit/tableSort'
import { fmtCount } from '../../../components/insights-kit/format'
import { siteRecordPath } from '../../../lib/explorerLinks'
import { provinceName } from '../../../lib/provinceNames'
import { LENS_LABELS, PERIODS, TOTALS, amount, byDay, byWork, clockOf, isEmpty, isFriday, listSummary, lookOf, secondOf, tagOf, titleOf } from '../../../pages/insights/activity/model'
import { Pick } from '../../kit/Controls'
import { RoundButton } from '../../kit/Heads'
import Run from '../../kit/Run'
import Symbol, { Tile } from '../../kit/Symbol'
import { More } from '../../lists/List'
import { useLayers } from '../../shell/history'
import { Bones, Empty, Trouble } from '../../shell/States'

/** The four numbers of the period; each opens what it counts. */
export function TotalsPage({ totals, onOpen }) {
  return (
    <div className="pn-fit">
      <div className="pn-grid">
        {TOTALS.map(({ key, name, unit, tone, icon }) => {
          const second = secondOf(key, totals)
          return (
            <button key={key} type="button" className="pn-tile3" onClick={() => onOpen(key)}>
              <Tile status={icon} tone={tone} />
              <b>{fmtCount(totals[key])} <small>{amount(totals[key], unit).split(' ')[1]}</small></b>
              <span>{name}</span>
              <small className={second.bad ? 'pn-late' : undefined}>{second.text}</small>
            </button>
          )
        })}
      </div>
      <p className="pn-hint">Only work done in UEP, no CPM imports</p>
    </div>
  )
}

const HEADS = { dt: 'DT', filed: 'Filed', ict: 'ICT', cra: 'CRA' }
/** Who did what. A name opens everything they did, a number only that. */
export function WhoPage({ data: { lens: grouped, rows, totals, period }, lenses, lens, onLens, onOpen }) {
  const [sort, setSort] = useState({ key: 'dt', dir: -1 })
  const cell = (n, name, onPress) => <td>{n ? <button type="button" aria-label={name} onClick={onPress}>{fmtCount(n)}</button> : '–'}</td>
  return (
    <div className="pn-fit">
      <section className="pn-card pn-grow is-long">
        {lenses.length > 1 && <Pick label="Group by" value={lens} options={lenses.map((value) => ({ value, label: `By ${LENS_LABELS[value].toLowerCase()}` }))} onChange={onLens} />}
        {isEmpty(totals) ? <NoActivity period={period} /> : (
          <Run label="Work done">
            <table>
              <thead><tr>
                <th scope="col">{LENS_LABELS[grouped]}</th>
                {TOTALS.map(({ key, name }) => <th key={key} scope="col" aria-sort={sort.key === key ? 'descending' : 'none'}><button type="button" aria-label={`${name}, highest first`} onClick={() => setSort({ key, dir: -1 })}>{HEADS[key]}</button></th>)}
              </tr></thead>
              <tbody>{sortRows(rows, sort, byWork).map((row) => (
                <tr key={row.key}>
                  <th scope="row"><button type="button" onClick={() => onOpen(null, { lens: grouped, key: row.key })}>{row.label}</button></th>
                  {TOTALS.map(({ key, name, unit }) => <Cell key={key}>{cell(row[key], `${row.label}, ${name}: ${amount(row[key], unit)}`, () => onOpen(key, { lens: grouped, key: row.key }))}</Cell>)}
                </tr>
              ))}</tbody>
              <tfoot><tr><th scope="row">Total</th>{TOTALS.map(({ key }) => <td key={key}>{fmtCount(totals[key])}</td>)}</tr></tfoot>
            </table>
          </Run>
        )}
      </section>
    </div>
  )
}
const Cell = ({ children }) => children

function NoActivity({ period }) {
  return <Empty title={`No activity ${PERIODS.find(({ value }) => value === period.key).empty}`}>{period.key === 'day' && isFriday(period.from) && 'Friday is the weekend.'}</Empty>
}

function Line({ item }) {
  const { icon, tone } = lookOf(item)
  return (
    <>
      <Tile status={icon} tone={tone} />
      <span><b>{titleOf(item)}, {tagOf(item)}</b><small><bdi>{item.contractor}</bdi>, {provinceName(item.province)}</small></span>
      <small><time dateTime={item.at}>{clockOf(item)}</time></small>
    </>
  )
}

/** A drive test opens its site; a filing or a decision opens its villages in place. */
function Entry({ item }) {
  const [isOpen, setOpen] = useState(false)
  if (item.type === 'dt') return <li><Link to={siteRecordPath(item.work_item_id)}><Line item={item} /></Link></li>
  return (
    <li>
      <button type="button" aria-expanded={isOpen} onClick={() => setOpen(!isOpen)}><Line item={item} /></button>
      {isOpen && (
        <p className="pn-in">
          <span>{item.letter ? `Letter ${item.letter}` : 'No letter number'}</span>
          {item.villages.map((village) => <Link key={village.id} to={siteRecordPath(village.work_item_id, village.code)}>{village.code ?? 'No village ID'}</Link>)}
        </p>
      )}
    </li>
  )
}

/** Every activity of the period, newest first, or those behind one number. */
export function FeedPage({ feed, view, chip, file, onNews }) {
  const { data, error, failure, loading, pending } = feed, { openSheet } = useLayers()
  if (!data) return error ? <Trouble error={failure} onRetry={feed.refresh} /> : <Bones />
  return (
    <div className="pn-fit">
      <section className="pn-card pn-grow is-long">
        <div className="pn-head">
          <h2>{listSummary(view.type, data)}</h2>
          {file && data.items.length > 0 && <RoundButton line="download" label="Export this list" onClick={() => openSheet({ name: 'export', file })} />}
        </div>
        {chip}
        {pending > 0 && <button type="button" className="pn-news" onClick={onNews}><Symbol name="renew" size={18} />{fmtCount(pending)} new, show</button>}
        <Run label="Activities" className="pn-feed" isBusy={loading}>
          {!data.items.length && <Empty title="No activity">{chip ? 'Nothing here in this period.' : 'Nothing was done in this period.'}</Empty>}
          {byDay(data.items).map(([day, items]) => (
            <section key={day} aria-label={day}>{view.period !== 'day' && <h3>{day}</h3>}<ul>{items.map((item) => <Entry key={item.key} item={item} />)}</ul></section>
          ))}
          {data.has_more && <More left={data.total - data.items.length} isLoading={loading} onMore={feed.more} />}
        </Run>
      </section>
    </div>
  )
}

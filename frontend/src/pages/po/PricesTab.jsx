import { useState } from 'react'
import SelectField from '../../components/insights-kit/SelectField'
import CountUp from '../../components/insights/CountUp'
import PriceMap from './PriceMap'
import SiteDrawing from './SiteDrawing'
import { CATEGORIES, GROUPS, PROVINCES, SCOPES, TYPES, percentText, priceOf, rialText, towerHeight, towerKind, towerName, typeOf } from './model'

const TOP_DOWN = ['TI', 'CWC', 'F', 'SA']

/** Every kind of PO, with the parts of a site that it pays. */
function Types({ data, type, onType }) {
  return (
    <section className="ik-card po-types" aria-label="PO type">
      {GROUPS.map((group) => (
        <div key={group} role="group" aria-label={group}>
          <h2>{group}</h2>
          {TYPES.filter((t) => t.group === group).map((t) => {
            const { scopes, share } = data.types[t.key]
            return (
              <button key={t.key} type="button" aria-pressed={type === t.key} onClick={() => onType(t.key)}>
                <span><b>{group === 'Classic star' ? t.hint.replace('New site minus', 'Without') : group === 'Classic' ? 'Whole site' : t.name}</b><em>{percentText(share)}</em></span>
                <i className="po-bar" aria-hidden="true">{Object.keys(SCOPES).map((s) => <u key={s} className={`is-${s}${scopes.includes(s) ? ' is-on' : ''}`} style={{ flexGrow: data.shares[s] }} />)}</i>
              </button>
            )
          })}
        </div>
      ))}
    </section>
  )
}

/** One price taken apart: what each part of the site costs. */
function Price({ data, pick, price }) {
  const { scopes } = data.types[pick.type]
  return (
    <section className="ik-card po-price" aria-label="Price of this PO">
      <SiteDrawing scopes={scopes} height={towerHeight(pick.tower)} label={`A site with a ${towerHeight(pick.tower)} meter tower. This PO pays ${scopes.map((s) => SCOPES[s]).join(', ')}.`} />
      <div>
        <dl>
          {TOP_DOWN.map((s) => (
            <div key={s} className={scopes.includes(s) ? 'is-on' : undefined}>
              <dt><i className={`is-${s}`} />{SCOPES[s]}</dt>
              <dd>{scopes.includes(s) ? <CountUp value={price.parts[s]} /> : 'Not in this PO'}<small>{percentText(data.shares[s])}</small></dd>
            </div>
          ))}
        </dl>
        <p className="po-total"><span>{typeOf(pick.type).name}, {towerName(pick.tower)}, category {price.category}</span><strong><CountUp value={price.amount} /></strong><em>IRR</em></p>
      </div>
    </section>
  )
}

/** Every tower by every category, in full rial. */
function PriceTable({ data, pick, forced, onPick, tools }) {
  return (
    <section className="ik-card po-prices" aria-labelledby="po-prices">
      <header><div><h2 id="po-prices">{typeOf(pick.type).name}, price in IRR</h2><p>{pick.province}{pick.bonus ? ', no advance payment' : ', with advance payment'}</p></div><div className="ik-tools">{tools}</div></header>
      <table>
        <thead><tr><th>Tower</th>{CATEGORIES.map((c) => <th key={c} className={forced && forced !== c ? 'is-off' : undefined}><b>{c}</b></th>)}</tr></thead>
        <tbody>
          {Object.keys(data.towers).sort((a, b) => towerHeight(a) - towerHeight(b) || b.length - a.length).map((tower) => (
            <tr key={tower} className={pick.tower === tower ? 'is-here' : undefined}>
              <th scope="row"><i aria-hidden="true" style={{ transform: `scaleY(${towerHeight(tower) / 60})` }} /><b>{towerHeight(tower)} m</b><small>{towerKind(tower)}</small></th>
              {CATEGORIES.map((c) => {
                const off = Boolean(forced) && forced !== c
                const price = priceOf({ ...pick, tower, category: c }, { ...data, provinces: { ...data.provinces, [pick.province]: { ...data.provinces[pick.province], forced: null } } })
                return <td key={c} className={off ? 'is-off' : undefined}><button type="button" disabled={off} aria-pressed={!off && pick.tower === tower && (forced ?? pick.category) === c} onClick={() => onPick({ tower, category: c })}><CountUp value={price.amount} /></button></td>
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="po-say">{forced ? `Every contractor is category ${forced} in ${pick.province}, so the other prices do not apply.` : 'Press a price to see what is in it.'}</p>
    </section>
  )
}

function Exceptions({ data }) {
  return (
    <>
      <h2 className="po-heading">Exceptions</h2>
      <div className="po-rules">
        {data.exceptions.map((x) => <section key={x.key} className="ik-card"><strong>{x.value}</strong><h3>{x.title}</h3><p>{x.text}</p></section>)}
      </div>
      <h2 className="po-heading">Other prices and rules</h2>
      <div className="po-extras">
        {data.extras.map((x) => (
          <section key={x.title} className="ik-card">
            <header><div><h2>{x.title}</h2><p>{x.note}</p></div></header>
            <table>
              <thead><tr><th aria-label="Item" />{x.cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
              <tbody>{x.rows.map(([name, ...cells]) => <tr key={name}><th scope="row">{name}</th>{cells.map((v, i) => <td key={x.cols[i]} className={typeof v === 'string' ? undefined : 'is-num'}>{v == null ? 'No price' : typeof v === 'number' ? rialText(v) : v}</td>)}</tr>)}</tbody>
            </table>
          </section>
        ))}
      </div>
    </>
  )
}

/** The price book as a picture: choose a PO, a tower and a place, and every price follows. */
export default function PricesTab({ data }) {
  const [pick, setPick] = useState({ type: 'classic', tower: '48', category: 'A', province: 'Gilan', bonus: false })
  const change = (more) => setPick((now) => ({ ...now, ...more }))
  const price = priceOf(pick, data)
  return (
    <>
      <Types data={data} type={pick.type} onType={(type) => change({ type })} />
      <div className="po-stage">
        <Price data={data} pick={pick} price={price} />
        <PriceTable data={data} pick={pick} forced={data.provinces[pick.province]?.forced} onPick={change} tools={(
          <>
            <SelectField label="Province" options={PROVINCES.map((p) => ({ value: p, label: p }))} value={pick.province} onChange={(province) => change({ province })} />
            <button type="button" className="po-switch" role="switch" aria-checked={pick.bonus} title="No advance payment" onClick={() => change({ bonus: !pick.bonus })}><i />{`+${percentText(data.bonus)}`}</button>
          </>
        )} />
        <PriceMap provinces={data.provinces} chosen={pick.province} onChoose={(province) => change({ province })} />
      </div>
      <Exceptions data={data} />
    </>
  )
}

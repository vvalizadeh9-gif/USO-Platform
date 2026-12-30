import { useNavigate } from 'react-router-dom'
import Glyph from '../../../../components/insights-kit/Glyph'
import ProvinceCell from '../../../../components/ProvinceCell'
import { Go, Quiet, Sheet, Switch } from '../../kit/parts'
import { SiteLines } from './SiteTable'
import { stageName, stepsOf } from './stages'

/** How far the site has come. */
const Way = ({ site }) => (
  <div className="wc-way">
    <ol aria-hidden="true">{stepsOf(site.stage).map((s) => <li key={s.key} className={`is-${s.state || 'next'}`} title={s.name} />)}</ol>
    <p><b>{stageName(site.stage)}</b>{site.since && ` since ${site.since}`}</p>
  </div>
)

const TAGS = { new: 'New', gone: 'Gone' }
const Verdict = ({ of }) => <span className={`wc-verdict is-${(of ?? 'none').toLowerCase()}`}>{of ?? 'None'}</span>

const Villages = ({ site }) => (
  <section>
    <h3>Villages <span>{site.villages_from === site.villages_to ? site.villages_to : `${site.villages_from} before, ${site.villages_to} now`}</span></h3>
    <table className="wc-homes">
      <thead><tr><th scope="col">Village</th><th scope="col"><span className="sr-only">Change</span></th><th scope="col">ICT</th><th scope="col">CRA</th></tr></thead>
      <tbody>{site.villages.map((v) => (
        <tr key={v.code ?? v.name} className={`is-${v.status}`}><th scope="row">{v.name}<small>{v.code}</small></th><td>{TAGS[v.status]}</td><td><Verdict of={v.ict} /></td><td><Verdict of={v.cra} /></td></tr>
      ))}</tbody>
    </table>
  </section>
)

function Effects({ site, retest, onRetest, canAnswer }) {
  const title = !site.asks ? 'What UEP did' : site.answer ? 'What it means' : canAnswer ? 'If you take it' : 'If the PM takes it'
  return (
    <section>
      <h3>{title}</h3>
      <ul className="wc-effects">
        {site.effects.map((e) => <li key={e.text} className={e.tone ? `is-${e.tone}` : ''}><Glyph name={e.icon} size={18} /><span>{e.text}</span></li>)}
        {site.can_retest && <li className={retest ? 'is-wait' : ''}><Glyph name="car" size={18} /><span>Back to drive test<small>{retest ? site.retest_why : 'The drive test stays done.'}</small></span>{canAnswer && <Switch label="Back to drive test" on={retest} onChange={onRetest} />}</li>}
      </ul>
    </section>
  )
}

/** One changed site, next to its list: everything needed to answer, without leaving the page. */
export default function SitePanel({ site, at, total, onMove, answer, retest, onRetest, onAnswer, onRestore, onClose }) {
  const navigate = useNavigate()
  const canAnswer = Boolean(onAnswer) && site.asks && !site.answer
  const foot = (
    <>
      {canAnswer && <><Go aria-pressed={answer === true} onClick={() => onAnswer(true)}>{answer === true && <Glyph name="tick" size={16} />}Take it</Go><Quiet aria-pressed={answer === false} onClick={() => onAnswer(false)}>{answer === false && <Glyph name="tick" size={16} />}Keep ours</Quiet></>}
      {onRestore && <Go onClick={onRestore}>Bring it back</Go>}
      <Quiet onClick={() => navigate(`/explorer?q=${encodeURIComponent(site.site_code)}`)}>Open in Explorer</Quiet>
    </>
  )
  return (
    <Sheet label={`Changes of ${site.site_code}`} onClose={onClose} foot={foot}>
      <div className="wc-turn" role="group" aria-label="Sites of this list">
        <button type="button" aria-label="Site before" disabled={at === 0} onClick={() => onMove(-1)}><Glyph name="left" size={16} /></button>
        <span>{at + 1} of {total}</span>
        <button type="button" aria-label="Next site" disabled={at === total - 1} onClick={() => onMove(1)}><Glyph name="right" size={16} /></button>
      </div>
      <div className="wc-one" key={site.id}>
        <h2 className="adm-huge">{site.site_code}</h2>
        <p className="adm-hint">{site.site_type}, <ProvinceCell name={site.province} />{site.contractor && `, ${site.contractor}`}</p>
        <Way site={site} />
        <section><h3>What the CPM changed</h3><div className="wc-swap"><SiteLines lines={site.lines} /></div></section>
        <Effects site={site} retest={retest} onRetest={onRetest} canAnswer={canAnswer} />
        {site.villages.length > 0 && <Villages site={site} />}
        {site.also.length > 0 && <section><h3>Also new in this file <span>already in UEP</span></h3><div className="wc-swap is-quiet"><SiteLines lines={site.also} /></div></section>}
      </div>
    </Sheet>
  )
}

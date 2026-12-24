import { useAuth } from '../../context/AuthContext'
import { formatNumber } from '../../lib/numbers'
import { REGION_MEASURES, areaLink } from '../../pages/home/RegionSummary'
import { useNavigate } from 'react-router-dom'
import { fmtRate } from '../../pages/insights/shared/model'
import { Lines } from '../kit/Figures'
import { TONE } from '../kit/tones'
import Screen from '../shell/Screen'
import { Empty, Loaded } from '../shell/States'
import { useRead } from '../shell/useRead'
import HomeHead from './HomeHead'

/** One measure against the whole country; it opens Status on that measure. */
const lineOf = (data, navigate) => ({ key, label }) => {
  const { count, rate } = data.totals[key], goal = data.national[key]
  return {
    key, name: label, note: `National ${fmtRate(goal)}`, n: rate ?? 0, goal, tone: key === 'onair' ? TONE.air : TONE.good,
    text: fmtRate(rate), isLate: rate != null && goal != null && rate < goal, more: formatNumber(count),
    onPress: () => navigate(areaLink(key).replace('tab=national', 'page=national')),
    spoken: `${label}, ${formatNumber(count)} villages, ${fmtRate(rate)}, national ${fmtRate(goal)}`,
  }
}

function Region({ data }) {
  const navigate = useNavigate()
  return (
    <div className="pn-fit">
      <section className="pn-card"><h2>{data.scope.label}</h2><p className="pn-big">{formatNumber(data.totals.villages)} <small>villages in all</small></p></section>
      <section className="pn-card pn-grow is-chart">
        <h2>Against the whole country</h2>
        <Lines max={100} rows={REGION_MEASURES.map(lineOf(data, navigate))} />
      </section>
    </div>
  )
}

/** A Regional manager's start page: how far their provinces are. */
export default function RegionHome() {
  const { user } = useAuth(), isLinked = user.kpi_linked !== false
  const read = useRead('/kpi/area', {}, isLinked)
  const provinces = read.data?.scope.provinces
  return (
    <Screen title="Home" head={<HomeHead note={provinces == null ? undefined : `Your provinces: ${formatNumber(provinces)}`} />}>
      {isLinked
        ? <Loaded read={read} shape="home">{(data) => <Region data={data} />}</Loaded>
        : <div className="pn-fit"><section className="pn-card pn-grow is-middle"><Empty title="No provinces yet">No provinces are linked to your account yet. Your administrator can add them.</Empty></section></div>}
    </Screen>
  )
}

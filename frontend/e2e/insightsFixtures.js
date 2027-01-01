// Insights (UEP-48): the Map with its ranks, at production size (31 provinces).
import { gapsMap } from './fixtures.js'

/** The map with the server's UEP-48 additions: each shape's approval rate
 * and rank (lowest first), and the national rates. */
export function rankedMap() {
  const approval = (f) => (f.reached ? Math.round(((f.reached - f.stopped) * 1000) / f.reached) / 10 : null)
  const rank = (rows) => {
    for (const k of ['onair', 'dt', 'ict', 'cra', 'both']) {
      const compared = rows.filter((r) => r[k].reached && !r[k].low_sample).sort((a, b) => approval(a[k]) - approval(b[k]))
      rows.forEach((r) => {
        const at = compared.indexOf(r)
        r[k] = { ...r[k], approval_rate: approval(r[k]), rank: at < 0 ? null : at + 1, of: compared.length }
      })
    }
    return rows
  }
  // Every step from the same site and village counts the steps card shows, so
  // the layers, the card and the list agree as the server's do.
  const step = (done, base, unit) => {
    const [passed, reached] = [done[unit], base[unit]]
    return { stopped: reached - passed, reached, rate: null, low_sample: reached < gapsMap.low_sample_threshold,
      sites: { approved: done.sites, reached: base.sites }, villages: { approved: done.villages, reached: base.villages } }
  }
  const extra = (r) => {
    const { delivery: d, ict, cra, both } = r.detail
    return {
      ...r,
      onair: step(d.on_air, d.assigned, 'sites'), dt: step(d.dt, d.on_air, 'sites'),
      ict: step(ict.approved, d.dt, 'villages'), cra: step(cra.approved, d.dt, 'villages'), both: step(both.approved, d.dt, 'villages'),
    }
  }
  const copy = (rows) => rows.map(extra)
  const total = extra(gapsMap.total)
  return {
    ...gapsMap,
    total,
    national: Object.fromEntries(['onair', 'dt', 'ict', 'cra', 'both'].map((k) => [k, approval(total[k])])),
    provinces: rank(copy(gapsMap.provinces)),
    regions: rank(copy(gapsMap.regions)),
  }
}

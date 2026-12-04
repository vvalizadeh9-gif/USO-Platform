import Icon from '../../components/Icon'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../../api/client'
import { describeBlobError, filenameFrom, saveBlob } from '../../lib/download'
import PageFrame from '../../components/PageFrame'
import { Banner, PageBar, Tabs } from '../../components/ui'
import { useToast } from '../../context/ToastContext'
import { useAuth } from '../../context/AuthContext'
import { CardBoundary } from '../../components/ErrorBoundary'
import BreakdownCard, { BreakdownTabs } from './BreakdownCard'
import { DrillProvider } from './DrillPanel'
import ContractorScorecard from './ContractorScorecard'
import InfoTip from './InfoTip'
import KpiBand, { ContractorKpiBand, KpiSkeleton } from './KpiBand'
import { DurationBars, ProvinceSplit } from './ContractorBreakdowns'
import MonthLabel from '../../components/MonthLabel'
import PipThisMonth from './PipThisMonth'
import ProvinceList, { ProvinceSearch, matchProvinces } from './ProvinceList'
import Section from '../../components/Section'
import DashboardActions, { ProvinceScope } from './Toolbar'
import FlowChart, { FlowKey } from './charts/FlowChart'
import FlowTable from './charts/FlowTable'
import { flowHasActivity, flowNotes, flowView, kpiSeries } from './charts/flowView'
import FlowLedger, { flowNet } from './charts/FlowLedger'
import { flowScale } from './charts/flowScale'
import { PROVINCE_LIMIT } from './constants'
import { count, deltaTone } from './format'
import { ongoingLink, problematicLink } from './links'
import { useDashboard } from './useDashboard'

const ONGOING_TABS = [
  { key: 'contractor', label: 'Contractor' },
  { key: 'province', label: 'Province' },
  { key: 'age', label: 'How long' },
]

/** The page's three views, as a segmented control in the title row. The view
 * lives in the address (`?tab=breakdowns`, `?tab=contractors-provinces`), so a
 * link or a bookmark opens it and Back returns to the one before; Overview is
 * the default and carries no param. The KPI band belongs to Overview: each
 * view is sized to fit one screen on the office display, and the band above
 * all three would push the other two past it. */
const OVERVIEW = 'overview'
const BREAKDOWNS = 'breakdowns'
const RANKINGS = 'contractors-provinces'
const VIEW_TABS = [
  { key: OVERVIEW, label: 'Overview' },
  { key: BREAKDOWNS, label: 'Breakdowns' },
  { key: RANKINGS, label: 'Contractors & provinces' },
]
/** A contractor compares no companies or provinces: two views (UEP-38). */
const OWN_TABS = VIEW_TABS.filter((t) => t.key !== RANKINGS)

/** Every breakdown bar is the accent, on the track: the bars are a share, and
 * the card's title names the state. Folded and uncategorized rows take the
 * darker neutral (see RankedBars). */
const BAR_COLOR = 'var(--uep-accent)'

const PROBLEMATIC_TABS = [
  { key: 'category', label: 'Category' },
  { key: 'age', label: 'How long' },
  { key: 'province', label: 'Province' },
]

function collapse(points, limit = PROVINCE_LIMIT) {
  if (!points || points.length <= limit + 1) return points || []
  const head = points.slice(0, limit)
  const tail = points.slice(limit)
  const rest = tail.reduce((sum, p) => sum + p.value, 0)
  return [...head, { name: `${count(tail.length)} more provinces`, value: rest, muted: true }]
}

export default function DriveTestProject() {
  const {
    overview,
    plan,
    trend,
    flow,
    provinceId,
    setProvince,
    refresh,
    refreshing,
  } = useDashboard()
  const [ongoingTab, setOngoingTab] = useState('contractor')
  const [problematicTab, setProblematicTab] = useState('category')
  const [flowAsTable, setFlowAsTable] = useState(false)
  const [provinceSearch, setProvinceSearch] = useState('')
  const [exporting, setExporting] = useState(false)
  const toast = useToast()
  const { user } = useAuth()
  const own = user?.role?.name === 'Contractor'
  const tabs = own ? OWN_TABS : VIEW_TABS

  const data = overview.data
  const provinces = useMemo(() => data?.provinces ?? [], [data])
  const provinceName = provinces.find((p) => p.id === provinceId)?.name

  const has = (field) => !data || Boolean(data[field])

  async function exportWorkbook() {
    setExporting(true)
    try {
      const res = await api.get('/drive-test/export', {
        params: provinceId == null ? {} : { province_id: provinceId },
        responseType: 'blob',
      })
      saveBlob(
        res.data,
        filenameFrom(
          res.headers,
          provinceName ? `dt-delivery-${provinceName}.xlsx` : 'dt-delivery.xlsx',
        ),
      )
    } catch (err) {
      toast.error('Export failed', await describeBlobError(err))
    } finally {
      setExporting(false)
    }
  }

  const [searchParams, setSearchParams] = useSearchParams()
  const requested = searchParams.get('tab')
  const view = tabs.some((t) => t.key === requested) ? requested : OVERVIEW
  // A contractor's old link to the third view lands on Overview (UEP-38).
  useEffect(() => {
    if (!own || requested !== RANKINGS) return
    const params = new URLSearchParams(searchParams)
    params.delete('tab')
    setSearchParams(params, { replace: true })
  }, [own, requested, searchParams, setSearchParams])
  const setView = useCallback(
    (next) => {
      const params = new URLSearchParams(searchParams)
      if (next === OVERVIEW) params.delete('tab')
      else params.set('tab', next)
      // Pushed, not replaced: Back returns to the view the reader came from.
      setSearchParams(params)
    },
    [searchParams, setSearchParams],
  )

  // The KPI sparklines: the same running totals the trend chart draws.
  const sparkSeries = useMemo(() => kpiSeries(flow.data), [flow.data])

  const contractorIdByName = useMemo(() => {
    const map = new Map()
    for (const row of data?.contractor_scorecard ?? []) {
      if (row.contractor_id != null) map.set(row.name, row.contractor_id)
    }
    return map
  }, [data])

  const ongoingViews = useMemo(() => {
    const b = data?.ongoing_breakdown
    if (!b) return {}
    const scope = provinceId == null ? {} : { provinceId }
    return {
      contractor: {
        points: b.by_contractor,
        unit: 'Contractor',
        color: BAR_COLOR,
        hrefFor: (p) => {
          const id = contractorIdByName.get(p.name)
          return id == null ? null : ongoingLink({ ...scope, contractorId: id })
        },
        note:
          b.without_contractor > 0
            ? `${count(b.without_contractor)} ongoing ${
                b.without_contractor === 1 ? 'site has' : 'sites have'
              } no contractor and are not shown above.`
            : 'Every ongoing site has a contractor.',
      },
      province: {
        points: collapse(b.by_province),
        unit: 'Province',
        color: BAR_COLOR,
        hrefFor: (p) => {
          const id = provinces.find((x) => x.name === p.name)?.id
          return id ? ongoingLink({ provinceId: id }) : null
        },
      },
      age: {
        points: b.by_age,
        unit: 'Held for',
        hrefFor: (p) => (p.key ? ongoingLink({ ...scope, ageBand: p.key }) : null),
        color: BAR_COLOR,
        note:
          b.without_assignment_date > 0
            ? `Measured from the day each site was assigned to a contractor. ` +
              `${count(b.without_assignment_date)} ongoing ` +
              `${b.without_assignment_date === 1 ? 'site is' : 'sites are'} not assigned to ` +
              'anyone yet, so no clock has started on them and they are not shown above.'
            : 'Measured from the day each site was assigned to a contractor — how long the ' +
              'company holding it now has held it.',
      },
    }
  }, [data, provinces, provinceId, contractorIdByName])

  const problematicViews = useMemo(() => {
    const b = data?.problematic_breakdown
    if (!b) return {}
    const scope = provinceId == null ? {} : { provinceId }
    return {
      category: {
        // "Uncategorized" is the absence of a category, drawn like a folded
        // row: italic name, neutral bar. It keeps its link.
        points: b.by_category.map((p) => (p.key === 'Uncategorized' ? { ...p, quiet: true } : p)),
        unit: 'Category',
        color: BAR_COLOR,
        hrefFor: (p) => problematicLink(p.key ? { ...scope, category: p.key } : scope),
        // One bar reading "Uncategorized, 100%" looks like a finding. It is
        // the absence of one, and says so.
        note:
          b.by_category.length > 0 && b.by_category.every((p) => p.key === 'Uncategorized')
            ? 'No site has a category yet — nothing to break down until they do.'
            : undefined,
      },
      age: {
        points: b.by_age,
        unit: 'Stuck for',
        hrefFor: (p) => (p.key ? problematicLink({ ...scope, ageBand: p.key }) : null),
        color: BAR_COLOR,
        note:
          b.without_problem_date > 0
            ? `Measured from the day each site last became problematic. ` +
              `${count(b.without_problem_date)} ` +
              `${b.without_problem_date === 1 ? 'site was' : 'sites were'} flagged by a ` +
              'CPM import, which records no date, so no clock has started on them and they ' +
              'are not shown above.'
            : 'Measured from the day each site last became problematic — a site ' +
              'flagged, fixed and flagged again is aged from the latest flag.',
      },
      province: {
        points: collapse(b.by_province),
        unit: 'Province',
        color: BAR_COLOR,
        hrefFor: (p) => {
          const id = provinces.find((x) => x.name === p.name)?.id
          return id ? problematicLink({ provinceId: id }) : null
        },
      },
    }
  }, [data, provinces, provinceId])

  return (
    <DrillProvider>
      <PageFrame
        className="dt-page"
        smallScreenNote
        bar={
          <PageBar
            title="Drive test dashboard"
            context={
              <ProvinceScope
                provinces={provinces}
                provinceId={provinceId}
                provinceName={provinceName}
                onChange={setProvince}
              />
            }
            actions={
              <DashboardActions
                onRefresh={refresh}
                refreshing={refreshing}
                generatedAt={data?.generated_at}
                onExport={exportWorkbook}
                exporting={exporting}
              />
            }
            tabs={<Tabs label="Dashboard view" tabs={tabs} value={view} onChange={setView} />}
          />
        }
      >
        <div className="dt-bench">
          {overview.error && (
            <Banner
              tone="error"
              className="dt-page-error"
              title="Could not load the drive test figures."
            >
              <p>Everything on this tab comes from that request, so there is nothing to show.</p>
              <button type="button" className="btn" onClick={refresh}>
                Try again
              </button>
            </Banner>
          )}

          {provinceId != null &&
          (own ? data?.total_assigned : data?.kpis.total_onair.value) === 0 ? (
            <EmptyProvince own={own} name={provinceName} onShowAll={() => setProvince(null)} />
          ) : view === OVERVIEW ? (
            <div className="dt-view" role="tabpanel" aria-label="Overview">
              {overview.loading && !data ? (
                <KpiSkeleton />
              ) : (
                data && (
                  <CardBoundary title="Totals" tile="cell-tower">
                    {own ? (
                      <ContractorKpiBand data={data} provinceId={provinceId} />
                    ) : (
                      <KpiBand kpis={data.kpis} provinceId={provinceId} series={sparkSeries} />
                    )}
                  </CardBoundary>
                )
              )}

              {/* The trend and the month side by side: the chart takes the rest
                  of the width, and a 380px column beside it holds PIP this month
                  over What moved. Both short cards stretch, so the column ends on
                  the chart card's bottom line. When the page is narrower than
                  980px (a container query on the bench, so it follows the page's
                  width, not the window's) everything stacks in one column: the
                  chart, PIP, then What moved. */}
              <div className="dt-grid2">
                {/* One-line header from the first frame: the table toggle and the
                    info icon arrive with the data, and a header that changed shape
                    as they did would jump under the reader. No subtitle: the chart
                    is always every month, cumulatively, and the info note says so. */}
                <Section
                  title={own ? 'Assigned vs DT done' : 'On air vs DT done'}
                  inline
                  state={flow}
                  onRetry={refresh}
                  skeletonRows={4}
                  className="dt-trend-section"
                  info={
                    flowHasActivity(flow.data) && (
                      <InfoTip label="How this chart is drawn">
                        {flowNotes(flow.data).map((line) => (
                          <span key={line} className="dt-info-line">
                            {line}
                          </span>
                        ))}
                      </InfoTip>
                    )
                  }
                  controls={
                    flowHasActivity(flow.data) && (
                      <button
                        type="button"
                        className="btn btn-ghost dt-flow-table-toggle"
                        aria-pressed={flowAsTable}
                        onClick={() => setFlowAsTable((v) => !v)}
                      >
                        {flowAsTable ? 'View as chart' : 'View as table'}
                      </button>
                    )
                  }
                >
                  {(f) =>
                    flowHasActivity(f) ? (
                      flowAsTable ? (
                        <>
                          {/* The chart draws its own key row (key and readout);
                              the table keeps it, reading the latest month. */}
                          <FlowKey view={flowView(f)} />
                          <FlowTable data={f} />
                        </>
                      ) : (
                        <FlowChart data={f} />
                      )
                    ) : (
                      <div className="dt-empty">
                        {own
                          ? 'Nothing has been assigned or drive-tested yet.'
                          : 'No on-air or drive-test activity has been recorded yet. The chart ' +
                            'fills in as sites go on air and are drive-tested.'}
                      </div>
                    )
                  }
                </Section>

                {/* PIP on top, What moved under it: what was promised for the
                    month in progress, then what the last month did. */}
                <div className="dt-stack">
                  <PipThisMonth
                    own={own}
                    state={plan}
                    onRetry={refresh}
                    scoped={provinceId != null}
                    provinceName={provinceName}
                  />

                  {trend.data?.latest_flows && (
                    <Section
                      title="What moved"
                      tile="chart--column"
                      subtitle={
                        <MonthLabel
                          label={`${trend.data.latest_flows.label} ${trend.data.latest_flows.shamsi_year}`}
                          suffix={trend.data.latest_flows.is_open && ' · in progress'}
                        />
                      }
                      inline
                      state={trend}
                      onRetry={refresh}
                      skeletonRows={3}
                      actions={<NetChange value={flowNet(trend.data.latest_flows)} />}
                      info={
                        <InfoTip label="How What moved is counted">
                          {own
                            ? 'Your sites, counted at the start of the month and today. '
                            : 'Completions are counted directly. Arrivals are derived from the ' +
                              'balances. Problem flags and resolutions are counted where the ' +
                              'platform dates the change and reconciled against the balances ' +
                              'where it does not. '}
                          The scale starts at {count(flowScale(trend.data.latest_flows).floor)}, not
                          zero.
                        </InfoTip>
                      }
                      className="dt-flow-section"
                    >
                      {(t) => <FlowLedger flows={t.latest_flows} monthLabel={t.latest_flows.label} />}
                    </Section>
                  )}
                </div>
              </div>
            </div>
          ) : view === BREAKDOWNS && own ? (
            <div className="dt-view" role="tabpanel" aria-label="Breakdowns">
              <div className="dt-pair">
                <Section
                  title="By province"
                  inline
                  className="dt-breakdown-section"
                  state={overview}
                  onRetry={refresh}
                >
                  {(d) => <ProvinceSplit rows={d.by_province} provinceId={provinceId} />}
                </Section>
                <Section
                  title="Assignment → DT done"
                  inline
                  className="dt-breakdown-section"
                  state={overview}
                  onRetry={refresh}
                >
                  {(d) => (
                    <DurationBars
                      points={d.by_duration}
                      noAssignmentDate={d.no_assignment_date}
                      noDtDate={d.no_dt_date}
                      provinceId={provinceId}
                    />
                  )}
                </Section>
              </div>
            </div>
          ) : view === BREAKDOWNS ? (
            <div className="dt-view" role="tabpanel" aria-label="Breakdowns">
              <div className="dt-pair">
                {has('ongoing_breakdown') && (
                  <Section
                    title="Ongoing breakdown"
                    inline
                    className="dt-breakdown-section"
                    state={overview}
                    onRetry={refresh}
                    actions={
                      data && <SectionTotal value={data.ongoing_breakdown.total} label="ongoing" />
                    }
                  >
                    {(d) => (
                      <>
                        <BreakdownTabs
                          idBase="dt-ongoing"
                          tabs={ONGOING_TABS}
                          tab={ongoingTab}
                          onTab={setOngoingTab}
                        />
                        <BreakdownCard
                          idBase="dt-ongoing"
                          tab={ongoingTab}
                          views={ongoingViews}
                          total={d.ongoing_breakdown.total}
                        />
                      </>
                    )}
                  </Section>
                )}

                {has('problematic_breakdown') && (
                  <Section
                    title="Problematic breakdown"
                    inline
                    className="dt-breakdown-section"
                    state={overview}
                    onRetry={refresh}
                    actions={
                      data && (
                        <SectionTotal value={data.problematic_breakdown.total} label="problematic" />
                      )
                    }
                  >
                    {(d) => (
                      <>
                        <BreakdownTabs
                          idBase="dt-problematic"
                          tabs={PROBLEMATIC_TABS}
                          tab={problematicTab}
                          onTab={setProblematicTab}
                        />
                        <BreakdownCard
                          idBase="dt-problematic"
                          tab={problematicTab}
                          views={problematicViews}
                          total={d.problematic_breakdown.total}
                        />
                      </>
                    )}
                  </Section>
                )}
              </div>
            </div>
          ) : (
            <div className="dt-view" role="tabpanel" aria-label="Contractors & provinces">
              {/* The two tables, stacked: side by side they do not fit this
                  page's width without hiding columns -- measured, see app.css. */}
              <div className="dt-tables">
                {has('contractor_scorecard') && (
                  <Section
                    title="Contractor scorecard"
                    subtitle={`Assignment = DT done + Ongoing${
                      plan.data?.month_label ? ` · PIP for ${plan.data.month_label}` : ''
                    }`}
                    inline
                    actions={
                      data && (
                        <SectionTotal value={data.contractor_scorecard.length} label="contractors" />
                      )
                    }
                    state={overview}
                    onRetry={refresh}
                    info={
                      <InfoTip label="What the scorecard counts">
                        <span className="dt-info-line">
                          Assignment = DT done + Ongoing. Problematic sites are not part of a
                          contractor&rsquo;s assignment: a site in a problem category has not been
                          handed to them, and counting it would mark a company down for work the
                          programme never gave it.
                        </span>
                        <span className="dt-info-line">
                          PIP plan and Achieved are this month&rsquo;s approved plan and what was
                          delivered against it.
                        </span>
                      </InfoTip>
                    }
                  >
                    {(d) => (
                      <ContractorScorecard
                        rows={d.contractor_scorecard}
                        plan={plan.data}
                        provinceId={provinceId}
                      />
                    )}
                  </Section>
                )}

                {has('province_breakdown') && (
                  <div className="dt-tables-cell">
                    <Section
                      title="Drive test progress by province"
                      subtitle={
                        data &&
                        `Gap = On air − DT done · ${
                          provinceSearch.trim()
                            ? `${count(matchProvinces(data.province_breakdown, provinceSearch).length)} of `
                            : ''
                        }${count(data.province_breakdown.length)} provinces`
                      }
                      inline
                      state={overview}
                      onRetry={refresh}
                      info={
                        <InfoTip label="How the province table reads">
                          <span className="dt-info-line">
                            Gap = On air − DT Done. Ongoing + Problematic can be lower than Gap,
                            because on-air sites with no DT status yet are counted in Gap only.
                          </span>
                          <span className="dt-info-line">
                            Sort any column; click a row to narrow the whole dashboard to that
                            province.
                          </span>
                        </InfoTip>
                      }
                      controls={<ProvinceSearch value={provinceSearch} onChange={setProvinceSearch} />}
                    >
                      {(d) => (
                        <ProvinceList
                          rows={d.province_breakdown}
                          provinces={d.provinces}
                          onProvince={setProvince}
                          search={provinceSearch}
                        />
                      )}
                    </Section>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </PageFrame>
    </DrillProvider>
  )
}

/** The month's net change in the backlog: ink, with its sign. Whether that
 * was good news is in `data-tone` and a visually hidden word, not a colour. */
function NetChange({ value }) {
  if (value == null) return null
  const tone = deltaTone(value, 'down') ?? 'flat'
  return (
    <span className="dt-section-total">
      <b className="tnum" data-tone={tone}>
        {value > 0 ? '+' : ''}
        {count(value)}
      </b>
      <span className="dt-sr-only">{NET_WORD[tone]}</span>
      <span>net</span>
    </span>
  )
}

const NET_WORD = { good: 'better', bad: 'worse', flat: 'no change' }

/** A breakdown's total, in the card header: ink, not the state's colour --
 * the card's title names the state. */
function SectionTotal({ value, label }) {
  return (
    <span className="dt-section-total">
      <b className="tnum">{count(value)}</b>
      <span>{label}</span>
    </span>
  )
}

/** A province with nothing on air: one centred card in place of the tab's
 * content, with the way back to the whole programme. */
function EmptyProvince({ own, name, onShowAll }) {
  return (
    <div className="dt-empty-province" role="status">
      <span className="ui-card-chip dt-card-tile" aria-hidden="true">
        <Icon name="cell-tower" size={16} />
      </span>
      <h2>
        No {own ? 'assigned' : 'on-air'} sites in{' '}
        <span className="dt-farsi">{name ?? 'this province'}</span> yet
      </h2>
      <p>
        Drive test figures appear here once a site in this province{' '}
        {own ? 'is assigned to you' : 'goes on air'}.
      </p>
      <button type="button" className="btn" onClick={onShowAll}>
        Show all provinces
      </button>
    </div>
  )
}

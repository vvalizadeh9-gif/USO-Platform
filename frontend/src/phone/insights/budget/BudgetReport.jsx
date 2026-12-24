import { useMemo } from 'react'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE, can } from '../../../lib/access'
import { DATES, MOVED, provinceLines, provincesOf, sumOf, together, viewOf, yearLines } from '../../../pages/budget/model'
import { changed, useLayers, useSearch } from '../../shell/history'
import { Empty, Loaded } from '../../shell/States'
import { useRead } from '../../shell/useRead'
import Report from '../shared/Report'
import AccountSheet from './AccountSheet'
import { MovesPage, TotalsPage, YearsPage } from './BudgetPages'
import { ProvincesPage } from './ProvincesPage'
import { FilesSheet, SourcesPage } from './SourcesPage'

const WHOLE = 'All Iran', ALL_YEARS = 'all years'

/** Every amount of a year, of a province, or of all of it. */
function accountOf(model, { year, province }) {
  const at = year == null ? null : model.years.indexOf(year)
  if (at != null && province === undefined) {
    return { title: String(year), lines: yearLines(model.rows[at], { extra: model.steps.extra.air[at], assigned: model.steps.years.asg[at] }) }
  }
  const list = provincesOf(model.provinces, at), one = list.find(({ id }) => id === province)
  const allocated = at == null ? sumOf(model.rows, 'budget') : model.rows[at].budget
  return { title: one?.name ?? WHOLE, lines: provinceLines({ one, all: together(list), allocated, span: year ?? ALL_YEARS }) }
}

/** Budget on a phone, to look at: new files are added on the computer. */
export default function BudgetReport() {
  const { user } = useAuth(), [params, write] = useSearch(), { sheet, openSheet } = useLayers()
  const asked = { price_date: params.get('price') ?? DATES[0].value, moved: params.get('moved') ?? MOVED[0].value }
  const read = useRead('/budget', asked), { data } = read, model = useMemo(() => (data?.ready ? viewOf(data) : null), [data])
  const fields = [
    { key: 'price', label: 'Price date', value: asked.price_date, normal: DATES[0].value, options: DATES },
    { key: 'moved', label: 'Sites that move to the next year', value: asked.moved, normal: MOVED[0].value, options: MOVED },
  ]
  const open = (account) => openSheet({ name: 'account', ...account })
  const page = (key, label, draw) => ({ key, label, draw: () => <Loaded read={read}>{() => (model ? draw() : <Missing names={data.missing} />)}</Loaded> })
  const pages = [
    page('totals', 'Totals', () => <TotalsPage model={model} onOpen={() => open({})} />),
    page('years', 'Years', () => <YearsPage model={model} step={params.get('step')} onStep={(step) => write(changed(params, { step }))} onOpen={(year) => open({ year })} />),
    page('moves', 'Moves', () => <MovesPage model={model} onOpen={(year) => open({ year })} />),
    page('provinces', 'Provinces', () => <ProvincesPage model={model} onOpen={(year, province) => open({ year, province })} />),
    can(user, FEATURE.BUDGET_SOURCES) && { key: 'sources', label: 'Sources', draw: () => <SourcesPage toCheck={data?.to_check ?? []} onOpen={(source) => openSheet({ name: 'files', source })} /> },
  ].filter(Boolean)
  return (
    <Report title="Budget" pages={pages} fields={fields} onFields={({ price, moved }) => write(changed(params, { ...(price && { price }), ...(moved && { moved }) }))}
      file={model ? { title: 'Budget', note: 'Every year, province and site, trillion rial', name: 'UEP_budget.xlsx', path: '/budget/export.xlsx', params: asked } : undefined}>
      {sheet?.name === 'account' && model && <AccountSheet {...accountOf(model, sheet)} />}
      {sheet?.name === 'files' && <FilesSheet source={sheet.source} />}
    </Report>
  )
}

function Missing({ names }) {
  return (
    <div className="pn-fit"><section className="pn-card pn-grow is-middle">
      <Empty title={`${names.join(' and ')} ${names.length > 1 ? 'are' : 'is'} not in UEP yet`}>The project manager can upload the Excel file on the computer.</Empty>
    </section></div>
  )
}

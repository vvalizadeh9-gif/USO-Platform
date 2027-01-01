// Insights › Map (UEP-77): what the page draws from one answer, what each
// control keeps in the address, and what the files and the details are asked
// for. The layout is checked in e2e/insightsMap.spec.js.
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { rankedMap } from '../../../../e2e/insightsFixtures.js'
import { panel, panelVillages } from '../../../../e2e/statusFixtures.js'
import { userWithAccess } from '../../../test/seededAccess'

vi.mock('../../../api/client', () => ({ default: { get: vi.fn() } }))
vi.mock('../../../context/ToastContext', () => ({ useToast: () => ({ error: vi.fn() }) }))
vi.mock('../../../components/NotificationCenter', () => ({ default: () => null }))
vi.mock('../../../lib/download', () => ({ saveBlob: vi.fn(), filenameFrom: () => 'server.xlsx', describeBlobError: vi.fn() }))
vi.mock('./mapPdf', () => ({ buildMapPdf: vi.fn(async () => new Blob()) }))
const auth = vi.hoisted(() => ({ user: null }))
vi.mock('../../../context/AuthContext', () => ({ useAuth: () => ({ user: auth.user, logout: vi.fn() }) }))

const api = (await import('../../../api/client')).default
const { saveBlob } = await import('../../../lib/download')
const { buildMapPdf } = await import('./mapPdf')
const MapPage = (await import('./MapPage.jsx')).default

const [TEHRAN, FARS, QOM] = ['تهران', 'فارس', 'قم']
const ANSWERS = { '/kpi/status/panel': panel, '/kpi/status/panel/villages': panelVillages }
function serve(map = rankedMap()) {
  api.get.mockReset()
  api.get.mockImplementation((path, { params = {} } = {}) => {
    if (path === '/gaps/map') return map instanceof Error ? Promise.reject(map) : Promise.resolve({ data: map })
    if (path.endsWith('.xlsx')) return Promise.resolve({ data: new Blob(), headers: {} })
    const query = new URLSearchParams()
    for (const [key, value] of Object.entries(params)) for (const one of [value].flat()) query.append(key, one)
    return Promise.resolve({ data: ANSWERS[path](`http://x/?${query}`, 'staff') })
  })
  return map
}
const asked = (path) => api.get.mock.calls.filter(([p]) => p === path).map(([, config]) => config.params)
const signedInAs = (name) => { auth.user = userWithAccess({ full_name: 'Test User', role: { name } }) }

function Where() {
  return <output data-testid="where">{decodeURIComponent(useLocation().search)}</output>
}
async function open(search = '') {
  render(<MemoryRouter initialEntries={[`/reports/map${search}`]}><MapPage /><Where /></MemoryRouter>)
  await screen.findByTestId('map-page')
}
const where = () => screen.getByTestId('where').textContent
const shapes = () => [...document.querySelectorAll('[data-shape]')]
const shape = (id) => document.querySelector(`[data-shape="${id}"]`)
const steps = () => screen.getByRole('group', { name: /^Steps/ })
const table = () => screen.getByRole('table')
const names = () => within(table()).getAllByRole('row').slice(1).map((r) => within(r).getByRole('rowheader').textContent)
const press = (name, within_ = screen) => userEvent.click(within_.getByRole('button', { name }))

beforeEach(() => {
  signedInAs('PM')
  serve()
  saveBlob.mockReset()
  buildMapPdf.mockClear()
})

describe('the layers', () => {
  it('opens on Drive test and draws CRA by region, the others by province', async () => {
    await open()
    expect(screen.getByRole('heading', { name: 'Drive-tested' })).toBeInTheDocument()
    expect(shapes()).toHaveLength(31)
    await press('CRA')
    expect(where()).toBe('?tab=cra')
    expect(screen.getByRole('heading', { name: 'CRA approved' })).toBeInTheDocument()
    expect(shapes()).toHaveLength(9)
    expect(screen.getByRole('heading', { name: 'CRA regions' })).toBeInTheDocument()
  })

  it.each([['onair', 'On air'], ['ict', 'ICT approved'], ['both', 'Accepted']])('opens ?tab=%s', async (tab, title) => {
    await open(`?tab=${tab}`)
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument()
  })
})

describe('a contractor', () => {
  it('has no On air on the map: its sites count from their assignment', async () => {
    signedInAs('Contractor')
    serve({ ...rankedMap(), scoped: true })
    await open('?tab=onair')
    expect(screen.getByRole('heading', { name: 'Drive-tested' })).toBeInTheDocument()
    expect(within(steps()).getAllByRole('button')[0]).toHaveTextContent('Drive-tested')
    expect(screen.getByTestId('map-page').textContent).not.toMatch(/on air/i)
    expect(screen.queryByRole('button', { name: 'On air' })).toBeNull()
  })
})

describe('the two switches', () => {
  it('keep the state and the form in the address, and never say Left', async () => {
    await open('?tab=ict')
    await press('Pending')
    expect(where()).toBe('?tab=ict&measure=pending_pct')
    expect(screen.getByRole('heading', { name: 'ICT pending' })).toBeInTheDocument()
    await press('Qty')
    expect(where()).toBe('?tab=ict&measure=pending_qty')
    expect(screen.getByText('Number of villages')).toBeInTheDocument()
    await press('Done')
    await press('%')
    expect(where()).toBe('?tab=ict')
    expect(document.body.textContent).not.toMatch(/\bLeft\b/)
  })

  it('leave the steps card on what is done', async () => {
    await open('?tab=ict')
    const before = steps().textContent
    await press('Pending')
    expect(steps().textContent).toBe(before)
    expect(within(steps()).getAllByRole('button').map((b) => b.textContent.split(/ ?[\d,]+ ?/)[0]))
      .toEqual(['On air', 'Drive-tested', 'ICT approved', 'CRA approved', 'Accepted'])
  })
})

describe('the list', () => {
  it('has every place, too few to compare last, and the country at the end', async () => {
    const { provinces, total } = rankedMap()
    await open('?tab=ict')
    const rows = names()
    expect(rows).toHaveLength(32)
    expect(rows.slice(-2)).toEqual(['Qom', 'National'])
    const compared = provinces.filter((p) => !p.ict.low_sample).sort((a, b) => a.ict.approval_rate - b.ict.approval_rate)
    expect(rows[0]).toBe(compared[0].name)
    const national = within(table()).getByRole('row', { name: /^National/ })
    expect(national).toHaveTextContent((total.ict.reached - total.ict.stopped).toLocaleString('en-US'))
  })

  it('sorts by a header, and turns round', async () => {
    await open()
    const head = within(table()).getByRole('columnheader', { name: 'Name' })
    await press('Name')
    expect(head).toHaveAttribute('aria-sort', 'ascending')
    expect(names()[0]).toBe('Alborz')
    await press('Name')
    expect(head).toHaveAttribute('aria-sort', 'descending')
  })

  it('adds up with a grey line for what has no province', async () => {
    const map = rankedMap()
    const lost = { ...map.provinces[0], key: null, name: 'Unknown province', attribution: 'unknown_province', region: null }
    serve({ ...map, provinces: [...map.provinces, lost] })
    await open()
    expect(names().slice(-2)).toEqual(['No province', 'National'])
    expect(screen.queryByRole('button', { name: 'No province' })).toBeNull()
    expect(shapes()).toHaveLength(31)
  })
})

describe('choosing a place', () => {
  it('by the map: the card opens it, a second click lets go', async () => {
    await open('?tab=ict')
    await userEvent.click(shape(TEHRAN))
    expect(where()).toBe(`?tab=ict&province=${TEHRAN}`)
    expect(shape(TEHRAN)).toHaveAttribute('aria-pressed', 'true')
    const { ict } = rankedMap().provinces.find((p) => p.key === TEHRAN)
    const card = screen.getByRole('region', { name: 'Tehran' })
    expect(within(card).getByRole('heading')).toHaveAttribute('title', `Rank ${ict.of - ict.rank + 1} of ${ict.of}`)
    expect(card).toHaveTextContent('National')
    await userEvent.click(shape(TEHRAN))
    expect(screen.getByRole('region', { name: 'Whole country' })).toBeInTheDocument()
  })

  it('by the list, and Esc, the x and the empty ground clear it', async () => {
    await open()
    for (const clear of [() => userEvent.keyboard('{Escape}'), () => press('Back to Whole country'), () => userEvent.click(screen.getByTestId('map-dt'))]) {
      await userEvent.click(within(table()).getByRole('button', { name: 'Fars' }))
      expect(where()).toBe(`?province=${FARS}`)
      await clear()
      expect(where()).toBe('')
    }
  })

  it('stays between province layers and clears for CRA', async () => {
    await open(`?tab=ict&province=${FARS}`)
    await press('Accepted')
    expect(where()).toContain(`province=${FARS}`)
    await press('CRA')
    expect(where()).toBe('?tab=cra')
  })

  it('has no rank and a hatched shape with too few to compare', async () => {
    await open(`?tab=ict&province=${QOM}`)
    expect(shape(QOM).getAttribute('class')).toContain('is-few')
    const card = screen.getByRole('region', { name: 'Qom' })
    expect(within(card).getByRole('heading')).not.toHaveAttribute('title')
  })

  it('goes round the map by arrow keys, with one stop in the tab order', async () => {
    await open()
    expect(shapes().filter((s) => s.getAttribute('tabindex') === '0')).toHaveLength(1)
    shape('اصفهان').focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(document.activeElement).not.toBe(shape('اصفهان'))
    const next = document.activeElement.dataset.shape
    await userEvent.keyboard('{Enter}')
    expect(where()).toBe(`?province=${next}`)
  })
})

describe('the colours', () => {
  it('light their places on a click, and go out on Esc', async () => {
    await open('?tab=ict')
    const top = within(screen.getByRole('group', { name: /^Colors/ })).getAllByRole('button').at(-1)
    await userEvent.click(top)
    expect(top).toHaveAttribute('aria-pressed', 'true')
    expect(document.querySelectorAll('.im-shapes .is-lit').length).toBeGreaterThan(0)
    await userEvent.keyboard('{Escape}')
    expect(top).toHaveAttribute('aria-pressed', 'false')
  })
})

describe('the details', () => {
  it('open on what is pending here, and export those villages under their own name', async () => {
    await open(`?province=${FARS}`)
    await press('Drive test pending, Fars: show details')
    const drawer = within(await screen.findByRole('dialog'))
    expect(drawer.getByRole('heading', { name: 'Drive test pending, Fars' })).toBeInTheDocument()
    const f = ['col:dt', 'onair:yes', `province:${FARS}`]
    await waitFor(() => expect(asked('/kpi/status/panel')).toEqual([{ f }]))
    await userEvent.click(await drawer.findByRole('button', { name: /^Export/ }))
    await waitFor(() => expect(asked('/kpi/status/panel/villages.xlsx')).toEqual([{ f }]))
    expect(saveBlob.mock.calls[0][1]).toMatch(/^UEP-Map-Drive-test-pending-Fars-\d{4}-\d{2}-\d{2}\.xlsx$/)
  })
})

describe('the export', () => {
  const pick = async (name) => {
    await press('Export')
    await userEvent.click(screen.getByRole('menuitem', { name }))
  }

  it('asks the server for the workbook of the chosen place', async () => {
    await open('?tab=cra&region=South')
    await pick(/^Excel/)
    await waitFor(() => expect(saveBlob).toHaveBeenCalledWith(expect.any(Blob), 'server.xlsx'))
    expect(asked('/gaps/map/export.xlsx')).toEqual([{ region: 'South' }])
  })

  it('draws the PDF from what the page shows', async () => {
    await open(`?tab=ict&measure=pending_qty&province=${FARS}`)
    await pick(/^PDF/)
    await waitFor(() => expect(saveBlob).toHaveBeenCalled())
    const [model] = buildMapPdf.mock.calls[0]
    expect(model).toMatchObject({ layer: { key: 'ict' }, measure: { state: 'pending', form: 'qty' }, place: { id: FARS } })
    expect(model.rows).toHaveLength(31)
    expect(saveBlob.mock.calls[0][1]).toMatch(/^UEP-Map-ICT-pending-Fars-/)
  })

  it('is not there without the permission', async () => {
    auth.user = { ...auth.user, access: undefined, features: [], role: { name: 'PM' } }
    await open()
    expect(screen.queryByRole('button', { name: 'Export' })).toBeNull()
  })
})

describe('a limited account', () => {
  it('sees its own places, the rest grey, and its own total', async () => {
    const map = rankedMap()
    serve({ ...map, scoped: true, provinces: map.provinces.filter((p) => [TEHRAN, FARS].includes(p.key)), regions: map.regions.slice(0, 1) })
    signedInAs('RegionalManager')
    await open()
    expect(shapes().map((s) => s.dataset.shape).sort()).toEqual([TEHRAN, FARS].sort())
    expect(names().at(-1)).toBe('Your area')
    expect(screen.getByRole('region', { name: 'Your area' })).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/National|Whole country/)
  })
})

describe('when something is off', () => {
  it('says that a province moved to another region', async () => {
    const map = rankedMap()
    serve({ ...map, provinces: map.provinces.map((p) => (p.key === TEHRAN ? { ...p, region: 'Central' } : p)) })
    await open()
    expect(screen.getByTestId('map-drift')).toHaveTextContent('Tehran is now in Central')
  })

  it('offers to try again when the figures do not come', async () => {
    serve(new Error('down'))
    render(<MemoryRouter initialEntries={['/reports/map']}><MapPage /></MemoryRouter>)
    const again = await screen.findByRole('button', { name: /try again/i })
    serve()
    await userEvent.click(again)
    expect(await screen.findByTestId('map-page')).toBeInTheDocument()
  })
})

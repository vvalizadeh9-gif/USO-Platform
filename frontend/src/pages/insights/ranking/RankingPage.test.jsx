// Ranking (UEP-79): the page shows the server's places and grades, opens one
// person, and keeps every choice in the address.
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { board, person } from '../../../../e2e/rankingFixtures'
import { ToastProvider } from '../../../context/ToastContext'
import { seededAccess } from '../../../test/seededAccess'

vi.mock('../../../api/client', () => ({ default: { get: vi.fn() } }))
vi.mock('../../../lib/shamsi', async (original) => ({ ...await original(), currentShamsiPeriod: () => ({ year: 1405, month: 9 }) }))
const authUser = vi.hoisted(() => ({ current: null }))
vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => globalThis.withSeededAccess({ user: authUser.current }),
}))

const api = (await import('../../../api/client')).default
const RankingPage = (await import('./RankingPage')).default

const GRADE = '/kpi/ranking/grade'
const urlOf = (path, params) => `http://uep${path}?${new URLSearchParams(params)}`
const ANSWERS = { [GRADE]: board, [`${GRADE}/person`]: person }
const answer = (path, { params } = {}) => Promise.resolve({ data: ANSWERS[path]?.(urlOf(path, params)) ?? new Blob(['x']), headers: {} })
const calls = (path) => api.get.mock.calls.filter(([p]) => p === path).map(([, config]) => config.params)

function Where() {
  return <output data-testid="where">{useLocation().search}</output>
}
const where = () => screen.getByTestId('where').textContent
const sheet = (name = 'Contractors') => screen.findByRole('region', { name })
const nameOf = (button) => button.querySelector('[dir]').textContent
const people = async (name) => within(await sheet(name)).getAllByRole('button', { name: /Open details/ })

function show(query = '', account = { role: { name: 'PM' }, full_name: 'Pat Person' }) {
  authUser.current = account
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={[`/reports/ranking${query}`]}><RankingPage /><Where /></MemoryRouter>
    </ToastProvider>,
  )
}
const pick = async (user, list, option) => {
  await user.click(screen.getByRole('button', { name: new RegExp(`^${list}: `) }))
  await user.click(screen.getByRole('option', { name: option }))
}

beforeEach(() => { api.get.mockReset().mockImplementation(answer) })

describe('the board', () => {
  it('has a line per person by share, and by quantity on a press', async () => {
    const user = userEvent.setup()
    show()
    expect((await people()).map(nameOf)).toEqual(['Novin Rasa', 'Zagros Netco', 'Pishro Fan', 'Arvand Tel', 'Kavir Towers', 'Damavand Link'])
    await user.click(screen.getByRole('button', { name: 'Order by quantity' }))
    expect((await people()).map(nameOf)).toEqual(['Zagros Netco', 'Kavir Towers', 'Pishro Fan', 'Arvand Tel', 'Novin Rasa', 'Damavand Link'])
    expect(calls(GRADE)).toEqual([{ work: 'dt', span: 'all' }])
  })

  it('says what the change is against, what the next grade takes, and the grade of every work', async () => {
    show()
    const [first, second] = (await people()).map((b) => b.closest('li'))
    expect(screen.getByText('Change: place today against 30 Aban, the end of last month')).toBeVisible()
    expect(first).toHaveTextContent('3 was 4')
    expect(first).toHaveTextContent('Top grade')
    expect(second).toHaveTextContent('15 more for B')
    expect(within(second).getByText(/^ICT approval: grade [A-D]$/)).toBeInTheDocument()
    expect(screen.getByText(/^Closest to the next grade/)).toHaveTextContent('Pishro Fan, 10 more for C')
  })

  it('counts the grades and all the work together', async () => {
    show()
    await sheet()
    const grades = screen.getByRole('region', { name: 'Grades' })
    expect(grades).toHaveTextContent('Grade A1 of 690% and more')
    expect(grades).toHaveTextContent('Grade D3 of 6Below 70%')
    expect(screen.getByRole('region', { name: 'All together' })).toHaveTextContent('Assigned and due1,358 sitesDrive-tested806 sites59% of assigned')
  })

  it('hides the change when there is no month before', async () => {
    api.get.mockImplementation((path, config) => answer(path, config).then((r) => ({ ...r, data: { ...r.data, before: null } })))
    show()
    await sheet()
    expect(screen.queryByText(/^Change:/)).toBeNull()
    expect(document.querySelector('.rk-move')).toBeNull()
  })
})

describe('the choices', () => {
  it('go into the address, and the cross puts the lists back', async () => {
    const user = userEvent.setup()
    show()
    await sheet()
    expect(screen.queryByRole('button', { name: 'Clear the filters' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Coordinators' }))
    await sheet('Coordinators')
    await user.click(screen.getByRole('button', { name: 'Both accepted' }))
    await pick(user, 'Period', 'One month')
    await pick(user, 'Month', 'Aban 1405')
    expect(where()).toBe('?league=coordinator&work=both&span=month&year=1405&month=8')
    await screen.findByText('of the plan')
    expect(calls(GRADE).at(-1)).toEqual({ work: 'both', span: 'month', year: 1405, month: 8 })
    await user.click(screen.getByRole('button', { name: 'Clear the filters' }))
    expect(where()).toBe('?league=coordinator&work=both')
  })

  it('open an old link', async () => {
    show('?tech=ict&month=0&by=qty')
    await sheet()
    expect(calls(GRADE)).toEqual([{ work: 'ict', span: 'year' }])
  })
})

describe('one person', () => {
  it('has the places, the way to the next grade, the base and the provinces', async () => {
    const user = userEvent.setup()
    show()
    await user.click((await people())[1])
    const panel = await screen.findByRole('dialog', { name: 'Zagros Netco' })
    expect(panel).toHaveTextContent('Contractor, Drive test, all until today')
    expect(panel).toHaveTextContent('Place 1 of 6')
    expect(panel).toHaveTextContent('Place 2 of 5')
    expect(panel).toHaveTextContent('15 more sites tested would bring grade B.')
    expect(panel).toHaveTextContent('240 tested, against 320 assigned sites. 12 more sites are not due yet and do not count.')
    expect(await within(panel).findByText('East Azerbaijan')).toBeVisible()
    expect(calls(`${GRADE}/person`)).toEqual([{ work: 'dt', span: 'all', group: 'contractor', person: 'Zagros Netco' }])
    await user.click(within(panel).getByRole('button', { name: 'Export villages' }))
    expect(calls(`${GRADE}/person.xlsx`)).toEqual([{ work: 'dt', span: 'all', group: 'contractor', person: 'Zagros Netco' }])
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('without a grade says why, and a closed month says "would have brought"', async () => {
    const user = userEvent.setup()
    show('?span=month&year=1405&month=8')
    const rows = await people()
    await user.click(rows.at(-1))
    const panel = await screen.findByRole('dialog')
    expect(panel).toHaveTextContent('Fewer than 5 to compare with, so there is no grade.')
    expect(await within(panel).findByText('Tested by province')).toBeVisible()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await user.click(rows[1])
    expect(await screen.findByRole('dialog')).toHaveTextContent('would have brought grade')
  })

  it.each([
    [{ reason: 'no_plan', base: null }, 'There is no approved plan for this period, so there is no grade.'],
    [{ reason: 'too_early', base: 0 }, 'Nothing is planned by today yet, so there is no grade.'],
  ])('tells %o apart', async (change, text) => {
    const user = userEvent.setup()
    api.get.mockImplementation((path, config) => answer(path, config).then((r) => {
      const row = r.data.groups?.contractor[0]
      if (row) Object.assign(row, { grade: null, pct: null, to_next: null, places: { ...row.places, pct: null, grade: null } }, change)
      return r
    }))
    show('?span=year')
    await user.click((await people()).find((b) => nameOf(b) === 'Zagros Netco'))
    expect(await screen.findByRole('dialog')).toHaveTextContent(text)
  })

  it('told which months have no plan', async () => {
    const user = userEvent.setup()
    api.get.mockImplementation((path, config) => answer(path, config).then((r) => {
      if (r.data.groups) r.data.groups.contractor[0].months_without_plan = 2
      return r
    }))
    show('?span=year')
    await user.click((await people())[1])
    expect(await screen.findByRole('dialog')).toHaveTextContent('2 months have no approved plan')
  })
})

describe('the states', () => {
  it('explains the rule', async () => {
    const user = userEvent.setup()
    show()
    await sheet()
    await user.click(screen.getByRole('button', { name: 'How the grade works' }))
    const guide = screen.getByRole('dialog', { name: 'How the grade works' })
    expect(within(guide).getByRole('row', { name: '5 200 of 500 40% D' })).toBeVisible()
    expect(guide).toHaveTextContent('fewer than 10 to compare with (5 in one month)')
  })

  it('says when there is nothing to rank', async () => {
    show('?year=1405&month=5')
    expect(await screen.findByText('Nothing to rank yet')).toBeVisible()
  })

  it('offers to try again after a failure', async () => {
    const user = userEvent.setup()
    api.get.mockImplementation((path, config) => (path === GRADE ? Promise.reject(new Error('down')) : answer(path, config)))
    show()
    const again = await screen.findByRole('button', { name: 'Try again' })
    api.get.mockImplementation(answer)
    await user.click(again)
    await sheet()
  })

  it('exports what is shown, only with the permission', async () => {
    const user = userEvent.setup()
    show('?work=ict')
    await sheet()
    await user.click(screen.getByRole('button', { name: 'Export' }))
    expect(calls(`${GRADE}.xlsx`)).toEqual([{ work: 'ict', span: 'all' }])
  })

  it('has no export without the permission', async () => {
    const user = userEvent.setup()
    const { exports: _, ...features } = seededAccess('PM').features
    show('', { role: { name: 'PM' }, full_name: 'Pat Person', access: { ...seededAccess('PM'), features } })
    await user.click((await people())[0])
    expect(await screen.findByRole('dialog')).toBeVisible()
    expect(screen.queryByRole('button', { name: /export/i, hidden: true })).toBeNull()
  })
})

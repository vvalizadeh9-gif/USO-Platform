// One coordinator assigns in all provinces (UEP-114): who may do what on
// the Assign pages, a pasted list, moving sites, and the progress of the rest.
import { act, fireEvent, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { asOwner, checkLines } from '../../../e2e/assignFixtures.js'
import { accessibilityProblems, card, open, place, posts, press, refusal, rows, said, serve } from '../../test/dtAppApi'
import { seededAccess } from '../../test/seededAccess'

vi.mock('../../api/client', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
const who = vi.hoisted(() => ({ access: undefined }))
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 7, role: { name: who.access.role }, access: who.access } }) }))

const api = (await import('../../api/client')).default
const HealthCheck = (await import('../HealthCheck')).default
const DriveTest = (await import('../DriveTest')).default

const PM = seededAccess('PM')
const COORDINATOR = seededAccess('Coordinator')
const OWNER = asOwner(COORDINATOR)
const PASTE = '/health-check?tab=assign&view=paste'
const HISTORY = '/health-check?tab=assign&view=history'

const draw = (address) => open(address, { '/health-check': <HealthCheck />, '/drive-test': <DriveTest /> })
const views = () => [...document.querySelectorAll('.dta-views [aria-pressed]:not(.dta-late)')].map((b) => b.textContent)
const box = () => screen.getByLabelText(/^Site ID-Site type/)
const paste = async (text) => {
  fireEvent.change(box(), { target: { value: text } })
  await act(() => new Promise((done) => { setTimeout(done, 360) })) // the list is read once typing stops
}
const checks = () => posts(api).filter(([url]) => url === '/assignments/check')
const others = () => posts(api).filter(([url]) => url !== '/assignments/check')

beforeEach(() => {
  vi.resetAllMocks()
  sessionStorage.clear()
  who.access = OWNER
  serve(api)
  api.post.mockImplementation(async (url, body) => ({ data: url === '/assignments/check' ? checkLines(body) : { id: 88 } }))
})

describe('who sees what', () => {
  it.each([['the PM', PM], ['the owner', OWNER]])('%s assigns, pastes and moves, in both processes', async (_, access) => {
    who.access = access
    const page = await draw('/health-check')
    expect(views()).toEqual(['To assign', 'History'])
    expect(screen.getAllByRole('checkbox').length).toBeGreaterThan(1)
    page.unmount()
    await draw('/drive-test')
    await press('Paste a list')
    expect(place()).toBe('/drive-test?tab=assign&view=paste')
    await press('Back to the list')
    await press('History')
    await press(rows()[3])
    expect(screen.getByRole('button', { name: /^Move \d+ waiting sites?$/ })).toBeInTheDocument()
  })

  it.each(['/health-check', PASTE])('another coordinator only sees the progress, at %s', async (address) => {
    who.access = COORDINATOR
    await draw(address)
    expect(views()).toEqual(['To assign', 'History'])
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Paste a list' })).toBeNull()
    const progress = card('Progress')
    expect(progress.getByText('Sara Karimi')).toBeInTheDocument()
    expect(progress.getByRole('list', { name: 'Steps' })).toHaveTextContent('To assign728With contractors320Results to check12')
    expect(await accessibilityProblems()).toBe('')
  })
})

it('lets another coordinator read the history, and move nothing', async () => {
  who.access = COORDINATOR
  await draw(HISTORY)
  expect(rows()).toHaveLength(30)
  expect(screen.queryByRole('button', { name: /^Move/ })).toBeNull()
})

describe('a pasted list', () => {
  it('says of each line whether it can be assigned, and assigns those that can', async () => {
    await draw(PASTE)
    await paste('SITE-10001-Macro\nSITE-10002-Macro\nSITE-10001-Macro\nSITE-20001-Macro\nS9-New site')
    expect(checks().at(-1)[1]).toMatchObject({ process: 'hc', lines: expect.arrayContaining(['S9-New site']) })
    expect(rows()).toHaveLength(4)
    expect(screen.getByText('Site not found')).toBeInTheDocument()
    expect(await accessibilityProblems()).toBe('')
    await press(/^Assign 2 to/)
    expect(others()).toEqual([['/hc/assignments', { contractor_id: expect.any(Number), work_item_ids: [2, 3] }]])
    expect(said()).toContain('2 sites assigned to')
    expect(box()).toHaveValue('SITE-20001-Macro\nS9-New site')
    await press('Undo')
    expect(others()[1][0]).toBe('/hc/assignments/88/undo')
    expect(box().value).toContain('SITE-10001-Macro')
    await paste('')
  })

  it('keeps the list when the server refuses', async () => {
    await draw(PASTE)
    await paste('SITE-10001-Macro')
    api.post.mockImplementation(async (url, body) => {
      if (url === '/assignments/check') return { data: checkLines(body) }
      throw refusal(409, 'SITE-10001 was assigned a moment ago')
    })
    await press(/^Assign 1 to/)
    expect(said()).toContain('SITE-10001 was assigned a moment ago')
    expect(box()).toHaveValue('SITE-10001-Macro')
    await paste('')
  })
})

describe('moving waiting sites of a batch to another contractor', () => {
  /** Every waiting site starts ticked. */
  const openMove = () => press(/^Move \d+ waiting sites?$/)

  it('needs a reason, and never offers the contractor who holds them', async () => {
    await draw(HISTORY)
    const holder = rows()[0].querySelector('.dta-c-con').textContent
    await openMove()
    const count = rows().length
    expect(screen.getAllByRole('checkbox', { checked: true }).length).toBeGreaterThanOrEqual(count)
    expect(screen.queryByRole('radio', { name: new RegExp(`^${holder}`) })).toBeNull()
    fireEvent.click(screen.getAllByRole('radio')[0])
    expect(screen.getByRole('button', { name: /^Move \d+ to/ })).toBeDisabled()
    fireEvent.change(screen.getByLabelText(/^Why/), { target: { value: ' No team there ' } })
    expect(await accessibilityProblems()).toBe('')
    await press(/^Move \d+ to/)
    expect(others()).toEqual([['/assignments/move', { process: 'hc', work_item_ids: expect.any(Array), contractor_id: expect.any(Number), reason: 'No team there' }]])
    expect(others()[0][1].work_item_ids).toHaveLength(count)
    // Back in the history, which says what was done.
    expect(said()).toContain(`${count} sites moved to`)
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    expect(screen.queryByLabelText(/^Why/)).toBeNull()
  })

  it('keeps the ticks and the reason when a result came in the meantime', async () => {
    await draw('/drive-test?tab=assign&view=move')
    await press(rows()[3])
    await openMove()
    fireEvent.click(screen.getAllByRole('radio')[0])
    fireEvent.change(screen.getByLabelText(/^Why/), { target: { value: 'Late' } })
    api.post.mockRejectedValue(refusal(409, 'One of these sites is no longer with a contractor.'))
    await press(/^Move \d+ to/)
    expect(said()).toContain('no longer with a contractor')
    expect(screen.getByRole('button', { name: /^Move \d+ to/ })).toBeEnabled()
    expect(screen.getByLabelText(/^Why/)).toHaveValue('Late')
  })
})

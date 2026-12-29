// One coordinator assigns in all provinces (UEP-114): who gets which view of
// the Assign pages, a pasted list, moving sites, and the progress of the rest.
import { act, fireEvent, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { asOwner, checkLines } from '../../../e2e/assignFixtures.js'
import { accessibilityProblems, card, open, posts, press, refusal, rows, said, serve } from '../../test/dtAppApi'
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
const MOVE = '/health-check?tab=assign&view=move'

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
    expect(views()).toEqual(['To assign', 'Paste a list', 'With contractors', 'Assignment history'])
    expect(screen.getAllByRole('checkbox').length).toBeGreaterThan(1)
    page.unmount()
    await draw('/drive-test')
    expect(views()).toEqual(['To assign', 'Paste a list', 'With contractors', 'Assignment history'])
  })

  it.each([PASTE, MOVE])('another coordinator only sees the progress, at %s too', async (address) => {
    who.access = COORDINATOR
    await draw(address)
    expect(views()).toEqual(['To assign', 'Assignment history'])
    expect(screen.queryByRole('checkbox')).toBeNull()
    const progress = card('Progress')
    expect(progress.getByText('Sara Karimi')).toBeInTheDocument()
    expect(progress.getByRole('list', { name: 'Steps' })).toHaveTextContent('To assign728With contractors320Results to check12')
    expect(await accessibilityProblems()).toBe('')
  })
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

describe('moving sites to another contractor', () => {
  const tickFirst = () => fireEvent.click(screen.getAllByRole('checkbox', { name: /^Select SITE/ })[0])

  it('needs a reason, and never offers the contractor who holds them', async () => {
    await draw(MOVE)
    const holder = rows()[0].querySelector('.dta-c-con').textContent
    tickFirst()
    expect(screen.queryByRole('radio', { name: new RegExp(`^${holder}`) })).toBeNull()
    fireEvent.click(screen.getAllByRole('radio')[0])
    expect(screen.getByRole('button', { name: /^Move 1 to/ })).toBeDisabled()
    fireEvent.change(screen.getByLabelText(/^Why/), { target: { value: ' No team there ' } })
    expect(await accessibilityProblems()).toBe('')
    await press(/^Move 1 to/)
    expect(others()).toEqual([['/assignments/move', { process: 'hc', work_item_ids: [expect.any(Number)], contractor_id: expect.any(Number), reason: 'No team there' }]])
    expect(said()).toContain('1 site moved to')
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    expect(screen.getByLabelText(/^Why/)).toHaveValue('')
  })

  it('keeps the ticks and the reason when a result came in the meantime', async () => {
    await draw('/drive-test?tab=assign&view=move')
    tickFirst()
    fireEvent.click(screen.getAllByRole('radio')[0])
    fireEvent.change(screen.getByLabelText(/^Why/), { target: { value: 'Late' } })
    api.post.mockRejectedValue(refusal(409, 'One of these sites is no longer with a contractor.'))
    await press(/^Move 1 to/)
    expect(said()).toContain('no longer with a contractor')
    expect(screen.getByRole('button', { name: /^Move 1 to/ })).toBeEnabled()
    expect(screen.getByLabelText(/^Why/)).toHaveValue('Late')
  })
})

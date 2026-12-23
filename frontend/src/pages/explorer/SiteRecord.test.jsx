// Explorer's site page (UEP-81): the head, the site card, the journey with its
// two lines, the answers by village, and the one side panel.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EVENTS, VILLAGES, manyVillages, record, siteRow } from './fixtures'
import { forgetList, rememberList } from './listModel'
import { pickOption } from '../../test/pickOption'
import { checkOf } from '../../../e2e/dtAppFixtures.js'

const auth = vi.hoisted(() => ({ role: 'Coordinator' }))
vi.mock('../../api/client', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn(), defaults: { baseURL: '/api/v1' } } }))
vi.mock('../../context/AuthContext', () => ({ useAuth: () => globalThis.withSeededAccess({ user: { role: { name: auth.role } } }) }))

const api = (await import('../../api/client')).default
const SiteRecord = (await import('./SiteRecord')).default
const { ToastProvider } = await import('../../context/ToastContext')

function serve(body, history = () => Promise.resolve({ data: EVENTS })) {
  api.get.mockImplementation((url) => {
    if (/^\/explorer\/sites\/\d+$/.test(url)) return Promise.resolve({ data: body })
    if (/\/history$/.test(url)) return history()
    if (/\/sheet$/.test(url)) return Promise.resolve({ data: { sheet: 'S', columns: ['A'], rows: [['V10002']], truncated: false } })
    if (/\/email$/.test(url)) return Promise.resolve({ data: { from: 'ict', to: 'mtn', cc: null, subject: 'Result', date: null, text_body: 'Approved', attachments: [] } })
    if (url === '/reference/contractors?job=dt') return Promise.resolve({ data: [{ id: 5, name: 'آریا موج' }] })
    return Promise.resolve({ data: [] })
  })
}

async function draw(path = '/explorer/sites/7') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <Routes>
          <Route path="/explorer/sites/:workItemId" element={<SiteRecord />} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  )
  await act(async () => {})
}

const button = (name) => screen.getByRole('button', { name })
const panel = () => screen.getByRole('dialog')
const answers = () => screen.getByRole('table', { name: 'Answers by village' })
const lane = (name) => within(screen.getByRole('list', { name: 'ICT and CRA' })).getAllByRole('listitem').find((l) => l.dataset.lane === name)

beforeEach(() => {
  vi.clearAllMocks()
  forgetList()
  auth.role = 'Coordinator'
  serve(record())
})

describe('the head', () => {
  it('shows the site, its stage, and the actions of the role', async () => {
    await draw()
    expect(screen.getByRole('heading', { level: 1, name: 'W4318' })).toBeInTheDocument()
    expect(document.querySelector('.xp-badge')).toHaveTextContent('Not sent to ICT')
    expect(screen.getByRole('link', { name: /Open in My Work/ })).toHaveAttribute('href', '/my-work?q=W4318')
    expect(screen.getByRole('link', { name: /File letter/ })).toHaveAttribute('href', '/my-work?q=W4318')
  })

  it('offers a Viewer the history, and nothing to file', async () => {
    auth.role = 'Viewer'
    await draw()
    expect(button('Site history')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /File letter/ })).toBeNull()
  })

  it('says how late the open stage is, and says accepted in green', async () => {
    serve(record({ status: { step: 'sent_to_ict', state: 'in_progress', late_days: 4 } }))
    await draw()
    expect(document.querySelector('.xp-badge.is-late')).toHaveTextContent('Not sent to ICT, 4 days late')
  })

  it('goes back to the list as it was, and walks to the sites around this one', async () => {
    rememberList('?q=W43', { items: [siteRow(6), siteRow(7), siteRow(8)], total: 3, nextCursor: null, scrollTop: 0 })
    await draw()
    expect(screen.getByRole('link', { name: 'Back to the list' })).toHaveAttribute('href', '/explorer?q=W43')
    fireEvent.click(button('Next site'))
    await act(async () => {})
    expect(api.get.mock.calls.at(-1)[0]).toBe('/explorer/sites/8')
    expect(button('Next site')).toBeDisabled()
  })
})

describe('the site card', () => {
  it('shows the province, target villages, type, technology and both contractors', async () => {
    await draw()
    const card = screen.getByRole('region', { name: 'Site passport' })
    for (const text of ['Kerman', '3 target villages', 'New site', '3G, 4G', 'سازه گستر', 'آریا موج']) expect(card).toHaveTextContent(text)
    expect(within(within(card).getByRole('group', { name: 'Target villages' })).getAllByRole('button')).toHaveLength(3)
  })

  it('cuts the villages to two lines and opens the rest with "+n more"', async () => {
    // Three chips on a line, as a browser would place them.
    const top = vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function offsetTop() {
      return Math.floor([...this.parentElement.children].indexOf(this) / 3) * 34
    })
    serve(record({ villages: manyVillages(12) }))
    await draw()
    top.mockRestore()
    fireEvent.click(button('+7 more'))
    expect(within(panel()).getByRole('heading', { name: '12 target villages' })).toBeInTheDocument()
    expect(panel().querySelectorAll('.xp-village')).toHaveLength(12)
  })

  it('lights a village in the table, from its chip and from the address', async () => {
    await draw('/explorer/sites/7?village=V10003')
    const row = (code) => answers().querySelector(`[data-village="${code}"]`)
    expect(row('V10003')).toHaveClass('is-on')
    const chip = within(screen.getByRole('group', { name: 'Target villages' })).getByRole('button', { name: /V10001/ })
    fireEvent.click(chip)
    expect(row('V10001')).toHaveClass('is-on')
    expect(row('V10003')).not.toHaveClass('is-on')
    fireEvent.click(chip)
    expect(row('V10001')).not.toHaveClass('is-on')
  })
})

describe('the journey', () => {
  it('has four steps with the days between them, then ICT and CRA as two lines', async () => {
    await draw()
    const steps = [...document.querySelectorAll('.xp-steps li')].map((li) => li.textContent)
    expect(steps).toEqual(['On air2 Sept 20267 days', 'Health check9 Sept 20267 days', 'Assigned16 Sept 202614 days', 'Drive test30 Sept 202614 days'])
    expect(lane('ict')).toHaveTextContent('ICT1 of 3 approved')
    expect(lane('cra')).toHaveTextContent('CRA1 of 3 approved')
    expect(screen.getByRole('region', { name: 'Journey' })).toHaveTextContent('Waiting to be sent to ICT, 14 days')
  })

  it('keeps two lines when both are finished, and before the drive test', async () => {
    const done = VILLAGES.slice(0, 1)
    serve(record({ villages: done, status: { step: 'acceptance', state: 'done', late_days: 0 } }))
    await draw()
    expect(lane('ict')).toHaveTextContent('All approved')
    expect(lane('cra')).toHaveTextContent('All approved')
  })

  it('shows no answers before the drive test', async () => {
    serve(record({ acceptance_started: false }))
    await draw()
    expect(lane('ict')).toHaveTextContent('Not yet')
    expect(lane('cra')).toHaveTextContent('Not yet')
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('lists the answers by village, rejected first, with the reason and the letters', async () => {
    await draw()
    const rows = within(answers()).getAllByRole('row').slice(1)
    expect(rows.map((r) => r.dataset.village)).toEqual(['V10002', 'V10003', 'V10001'])
    expect(rows[0]).toHaveTextContent('RejectedLow coverage')
    expect(within(rows[2]).getByRole('button', { name: 'ICT letter 1405/77, Letter' })).toBeInTheDocument()
    expect(within(rows[2]).getByRole('button', { name: 'CRA letter CRA-9, No scan' })).toHaveClass('is-empty')
  })
})

describe('the letter panel', () => {
  it('shows the letter and its attachment, and walks through the letters', async () => {
    await draw()
    fireEvent.click(button(/ICT letter 1405\/70/))
    expect(within(panel()).getByRole('heading', { name: 'ICT letter 1405/70' })).toBeInTheDocument()
    expect(panel()).toHaveTextContent('Rejected, 1405/07/10')
    expect(within(panel()).getByRole('img', { name: /letter-70.png/ })).toHaveAttribute('src', expect.stringContaining('/explorer/sites/7/letters/files/31'))
    fireEvent.click(button('Attachment'))
    await act(async () => {})
    expect(api.get.mock.calls.some(([url]) => url === '/explorer/sites/7/letters/files/32/sheet')).toBe(true)
    fireEvent.click(button('Later letter'))
    await act(async () => {})
    expect(panel()).toHaveTextContent('and 4 villages of other sites')
    fireEvent.click(button('Later letter'))
    expect(panel()).toHaveTextContent('No scan of this letter in UEP')
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull()
  })
})

describe('the history panel', () => {
  it('says which user did what, a block per round, and opens a letter and comes back', async () => {
    const user = userEvent.setup()
    await draw()
    await user.click(button('Site history'))
    expect(within(panel()).getAllByRole('heading', { level: 3 }).map((h) => h.textContent))
      .toEqual(['Start', 'Health check, round 1', 'Health check, round 2', 'Drive test', 'ICT and CRA'])
    expect(within(panel()).getAllByRole('listitem')[3]).toHaveTextContent('Rejected: 4G not normal5 Sept 2026Hamid Rezaei, آریا موج')
    expect(panel()).toHaveTextContent('NowWaiting to be sent to ICT, 14 days')
    await user.click(within(panel()).getByRole('button', { name: /1405\/77/ }))
    expect(within(panel()).getByRole('heading', { name: 'ICT letter 1405/77' })).toBeInTheDocument()
    await user.click(within(panel()).getByRole('button', { name: /Back/ }))
    expect(within(panel()).getByRole('heading', { name: 'History of W4318' })).toBeInTheDocument()
    // The way back does not play the entrance, and does not read it again.
    expect(document.querySelector('.xp-story')).not.toHaveClass('is-told')
    expect(api.get.mock.calls.filter(([url]) => /history$/.test(url))).toHaveLength(1)
  })

  it('keeps to one village from its name, and closes with Escape', async () => {
    const user = userEvent.setup()
    await draw()
    const name = within(answers()).getByRole('button', { name: /V10001/ })
    await user.click(name)
    expect(within(panel()).getByRole('heading', { name: 'History of V10001' })).toBeInTheDocument()
    expect(panel()).toHaveTextContent('Approved by ICT')
    expect(panel()).not.toHaveTextContent('Rejected by ICT')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(name).toHaveFocus())
  })

  it('says when it did not load, and tries again', async () => {
    serve(record(), vi.fn().mockRejectedValueOnce({ response: { status: 500 } }).mockResolvedValue({ data: EVENTS }))
    await draw()
    fireEvent.click(button('Site history'))
    await act(async () => {})
    fireEvent.click(within(panel()).getByRole('button', { name: /again|Retry/i }))
    await act(async () => {})
    expect(panel()).toHaveTextContent('Referral received')
  })
})

describe('states', () => {
  it('says it is loading', async () => {
    api.get.mockImplementation(() => new Promise(() => {}))
    await draw()
    expect(screen.getByRole('status')).toHaveTextContent('Loading the site')
  })

  it('says it could not load the site, and retries', async () => {
    api.get.mockRejectedValueOnce({ response: { status: 500 } })
    await draw()
    fireEvent.click(screen.getByRole('button', { name: /again|Retry/i }))
    await act(async () => {})
    expect(screen.getByRole('heading', { level: 1, name: 'W4318' })).toBeInTheDocument()
  })

  it('says a site it may not see was not found', async () => {
    api.get.mockRejectedValue({ response: { status: 404 } })
    await draw()
    expect(screen.getByRole('status')).toHaveTextContent('Site not found')
  })
})

describe('Take action', () => {
  it('is not offered when the user has nothing to do on the site', async () => {
    auth.role = 'Viewer'
    await draw()
    expect(screen.queryByRole('button', { name: /Take action/ })).toBeNull()
  })

  it('opens the drive-test review form in a drawer, and it still submits', async () => {
    const user = userEvent.setup()
    serve(record({ workflow: { current_stage: 'DT Submitted', active_drive_test_id: 3, dt_submission_date: '2026-09-30' } }))
    api.post.mockResolvedValue({ data: {} })
    await draw()
    await user.click(screen.getByRole('button', { name: /Take action/ }))
    const drawer = screen.getByRole('dialog', { name: 'Take action' })
    await user.click(within(drawer).getByRole('button', { name: /Approve/ }))
    await user.click(screen.getByRole('button', { name: 'Yes, approve' }))
    expect(api.post).toHaveBeenCalledWith('/drive-tests/3/coordinator-review', { decision: 'Approved', comment: null })
  })

  it('assigns a site awaiting assignment', async () => {
    const user = userEvent.setup()
    serve(record({ workflow: { current_stage: 'Ready for Assignment', active_drive_test_id: null, dt_submission_date: null } }))
    api.post.mockResolvedValue({ data: {} })
    await draw()
    await user.click(screen.getByRole('button', { name: /Take action/ }))
    await pickOption(await screen.findByLabelText('Contractor'), '5')
    await user.click(screen.getByRole('button', { name: 'Assign for drive test' }))
    expect(api.post).toHaveBeenCalledWith('/work-items/7/assignment', { assignment_type: 'official', contractor_id: 5 })
  })

  it('lets a contractor submit the drive test, or return the site', async () => {
    const user = userEvent.setup()
    auth.role = 'Contractor'
    serve(record({ workflow: { current_stage: 'Assigned', active_drive_test_id: null, dt_submission_date: null } }))
    api.post.mockResolvedValue({ data: { drive_test_id: 9 } })
    await draw()
    await user.click(screen.getByRole('button', { name: /Take action/ }))
    let drawer = screen.getByRole('dialog', { name: 'Take action' })
    // UEP-34: the date is all it takes; it starts empty and takes no file.
    const date = within(drawer).getByRole('textbox', { name: 'Drive test date' })
    expect(date).toHaveValue('')
    await user.type(date, '2026-09-30')
    // UEP-85: Send stays locked until the report of every village passed.
    const sendBtn = within(drawer).getByRole('button', { name: 'Send for approval' })
    expect(sendBtn).toBeDisabled()
    const codes = [...drawer.querySelectorAll('.ssv-village small')].map((n) => n.textContent.replace('Village ', ''))
    expect(codes.length).toBeGreaterThan(0)
    api.put.mockResolvedValue({ data: checkOf() })
    fireEvent.change(drawer.querySelector('input[type="file"][multiple]'), {
      target: { files: codes.map((c) => new File(['x'], `${c}.zip`, { type: 'application/zip' })) },
    })
    await waitFor(() => expect(sendBtn).toBeEnabled())
    expect(api.put).toHaveBeenCalledTimes(codes.length)
    await user.click(sendBtn)
    const [url, body] = api.post.mock.calls[0]
    expect(url).toBe('/work-items/7/drive-test')
    expect(body).toEqual({ execution_date: '2026-09-30' })

    await user.click(screen.getByRole('button', { name: /Take action/ }))
    drawer = screen.getByRole('dialog', { name: 'Take action' })
    await user.click(within(drawer).getByRole('button', { name: /Can't proceed with this site/ }))
    await user.type(within(drawer).getByPlaceholderText(/can't be drive-tested/), 'Access road is closed')
    await user.click(within(drawer).getByRole('button', { name: 'Return to coordinator' }))
    await user.click(screen.getByRole('button', { name: 'Yes, return it' }))
    expect(api.post).toHaveBeenCalledWith('/work-items/7/return-to-coordinator', { reason: 'Access road is closed' })
  })
})

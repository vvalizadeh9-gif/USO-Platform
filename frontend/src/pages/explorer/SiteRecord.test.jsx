// Explorer's site page (UEP-81): the head, the site card, the journey with its
// two lines, the answers by village, and the one side panel.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EVENTS, VILLAGES, manyVillages, record, siteRow } from './fixtures'
import { forgetList, rememberList } from './listModel'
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
    expect(button('Site history')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /My Work|File letter/ })).toBeNull()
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
    expect(api.get.mock.calls.map(([url]) => url)).toContain('/explorer/sites/8')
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
  const step = (key) => document.querySelector(`[data-step="${key}"]`)
  const stage = (name) => within(screen.getByRole('region', { name: `Actions of ${name}` }))

  it('has every step from on air to the two results, with their days', async () => {
    await draw()
    expect([...document.querySelectorAll('.xf-step b')].map((b) => b.textContent)).toEqual([
      'On air', 'Health check', 'Assigned', 'Drive test', 'ICT HQ', 'ICT provinces', 'ICT result', 'CRA HQ', 'CRA regions', 'CRA result',
    ])
    expect(step('on_air')).toHaveTextContent('On air2 Sept 2026')
    expect(step('dt_done')).toHaveTextContent('30 Sept 2026')
    expect(step('ict_result')).toHaveTextContent('1 of 3 approved')
    expect(step('cra_result')).toHaveTextContent('1 of 3 approved')
  })

  it('says when both offices approved all', async () => {
    serve(record({ villages: VILLAGES.slice(0, 1), status: { step: 'acceptance', state: 'done', late_days: 0 } }))
    await draw()
    expect(step('ict_result')).toHaveTextContent('All approved')
    expect(step('cra_result')).toHaveTextContent('All approved')
  })

  it('shows no answers before the drive test', async () => {
    serve(record({ acceptance_started: false }))
    await draw()
    expect(step('ict_result')).toHaveTextContent('Not yet')
    expect(step('cra_result')).toHaveTextContent('Not yet')
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('shows who did what in the pressed step', async () => {
    await draw()
    fireEvent.click(within(step('health_check')).getByRole('button'))
    expect(within(step('health_check')).getByRole('button')).toHaveAttribute('aria-pressed', 'true')
    expect(stage('Health check').getByText('Rejected: 4G not normal')).toBeInTheDocument()
    fireEvent.click(within(step('cra_regions')).getByRole('button'))
    expect(stage('CRA regions').getByText('No actions yet')).toBeInTheDocument()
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
    expect(panel()).toHaveTextContent('NowNot sent to ICT')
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

describe('the next step', () => {
  const at = (stage, more) => serve(record({ workflow: { current_stage: stage, active_drive_test_id: null, dt_submission_date: null, ...more } }))
  const step = () => screen.queryByRole('link', { name: /drive test$/ })

  it('is not offered when the user has nothing to do on the site', async () => {
    auth.role = 'Viewer'
    at('Assigned')
    await draw()
    expect(step()).toBeNull()
    expect(screen.queryByRole('button', { name: 'Send drive test' })).toBeNull()
  })

  it.each([
    ['PM', 'Ready for Assignment', {}, 'Assign drive test', '/drive-test?tab=assign&q=W4318'],
    ['PM', 'DT Submitted', { active_drive_test_id: 3 }, 'Review drive test', '/drive-test?tab=tests&q=W4318'],
    ['Contractor', 'Assigned', {}, 'Send drive test', '/my-drive-tests?item=7'],
  ])('takes a %s at %s to the page that does it', async (role, stage, more, name, to) => {
    auth.role = role
    at(stage, more)
    await draw()
    expect(step()).toHaveAccessibleName(name)
    expect(step()).toHaveAttribute('href', to)
  })

  it('lets the PM send the drive test of a contractor, with one ZIP and the date', async () => {
    const user = userEvent.setup()
    auth.role = 'PM'
    at('Assigned')
    api.put.mockResolvedValue({ data: { id: 'p1' } })
    api.post.mockImplementation(async (url) => ({ data: /site-zip/.test(url)
      ? { villages: VILLAGES.map((v) => ({ village_id: v.id, check: checkOf() })) } : { drive_test_id: 9 } }))
    await draw()
    await user.click(button('Send drive test'))
    const drawer = within(panel())
    expect(drawer.getByRole('button', { name: 'Send for approval' })).toBeDisabled()
    await act(async () => { fireEvent.change(screen.getByLabelText('Site ZIP file'), { target: { files: [new File(['x'], 'W4318.zip')] } }) })
    await waitFor(() => expect(drawer.getByText(`All ${VILLAGES.length} villages passed`)).toBeInTheDocument())
    fireEvent.change(drawer.getByRole('textbox', { name: 'Drive test date' }), { target: { value: '2026-09-30' } })
    await user.click(drawer.getByRole('button', { name: 'Send for approval' }))
    expect(api.post).toHaveBeenCalledWith('/work-items/7/drive-test', { execution_date: '2026-09-30' })
  })

  it('asks before an upload is left', async () => {
    const user = userEvent.setup()
    auth.role = 'PM'
    at('Assigned')
    await draw()
    await user.click(button('Send drive test'))
    fireEvent.change(within(panel()).getByRole('textbox', { name: 'Drive test date' }), { target: { value: '2026-09-30' } })
    await user.keyboard('{Escape}')
    await user.click(button('Stay'))
    expect(button('Send for approval')).toBeInTheDocument()
  })
})

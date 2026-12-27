// The contractor's own pages (UEP-83): Health check, Drive tests and
// Submissions.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as D from '../../e2e/dtAppFixtures.js'
import * as W from '../../e2e/workFixtures.js'
import { accessibilityProblems, card, codes, headers, list, open, place, posts, press, refusal, rows, said, serve, type } from '../test/dtAppApi'

vi.mock('../api/client', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => globalThis.withSeededAccess({ user: { id: 9, role: { name: 'Contractor' } } }) }))

const api = (await import('../api/client')).default
const MyHealthCheck = (await import('./MyHealthCheck')).default
const MyDriveTests = (await import('./MyDriveTests')).default
const MySubmissions = (await import('./MySubmissions')).default

const draw = (address, own) => {
  serve(api, own)
  return open(address, { '/my-health-check': <MyHealthCheck />, '/my-drive-tests': <MyDriveTests />, '/my-submissions': <MySubmissions /> })
}
const button = (name) => screen.getByRole('button', { name })
const zip = (name) => new File(['PK'], name, { type: 'application/zip' })
/** Chooses files and lets the server answer: each with `answers` in turn, or with one that passed. */
async function giveReports(files, ...answers) {
  api.put.mockResolvedValue({ data: D.checkOf() })
  answers.forEach((a) => (a instanceof Error ? api.put.mockRejectedValueOnce(a) : api.put.mockResolvedValueOnce({ data: a })))
  await act(async () => { fireEvent.change(screen.getByLabelText('SSV report files'), { target: { files } }) })
  await act(() => new Promise((done) => { setTimeout(done, 60) }))
}
/** What the web component shows, inside its shadow. */
const route = () => within(document.querySelector('uep-report-route').shadowRoot)

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-01T09:00:00Z') })
})
afterEach(() => vi.useRealTimers())

describe('My drive tests', () => {
  const site = (id, more) => ({
    work_item_id: id, site_code: `SITE-${id}`, province: 'کرمان', site_type: 'New site', requested_technologies: ['3G', '4G'], on_air_date: '2026-10-05',
    sla_days: 14, status: 'with_contractor', sent_back_comment: null, villages: [{ id: id * 10, code: `370${id}`, name: 'گلزار' }], ...more,
  })
  const QUEUE = [
    site(1, { days_since_assigned: 8 }),
    site(2, { days_since_assigned: 17, status: 'sent_back', sent_back_comment: 'Route coverage incomplete' }),
    site(3, { days_since_assigned: 12, villages: [{ id: 30, code: '3703', name: 'گلزار' }, { id: 31, code: '3704', name: 'رابر' }] }),
  ]
  const own = { '/drive-tests/my/queue': QUEUE }
  const form = () => card('Drive test form')

  it('puts the late sites first and opens the first', async () => {
    await draw('/my-drive-tests', own)
    expect(headers()).toEqual(['Site', 'Passed', 'Due'])
    expect(codes()).toEqual(['SITE-2', 'SITE-3', 'SITE-1'])
    expect(form().getByRole('heading', { name: 'SITE-2' })).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent('Sent back: Route coverage incomplete')
  })

  it.each([['item=3', 'SITE-3', 3], ['status=sent_back', 'SITE-2', 1], ['status=with_contractor', 'SITE-3', 2], ['status=late', 'SITE-2', 1]])(
    'opens an older link with ?%s', async (query, code, count) => {
      await draw(`/my-drive-tests?${query}`, own)
      expect(form().getByRole('heading', { name: code })).toBeInTheDocument()
      expect(rows()).toHaveLength(count)
    })

  it('says what is still needed, then sends the date and one report per village', async () => {
    await draw('/my-drive-tests?item=3', own)
    expect(screen.getByText('Still needed: date and 2 passed reports')).toBeInTheDocument()
    expect(button('Send for approval')).toBeDisabled()
    type('Drive test date', '28/11/2026')
    await giveReports([zip('SSV_3703.zip'), zip('SSV_3704.zip')])
    expect(api.put.mock.calls.map(([path]) => path)).toEqual(['/work-items/3/villages/30/report', '/work-items/3/villages/31/report'])
    expect(route().getByRole('heading', { name: 'All 20 items passed' })).toBeInTheDocument()
    expect(screen.getByText('You cannot change it after sending')).toBeInTheDocument()
    await press('Send for approval')
    expect(posts(api)).toEqual([['/work-items/3/drive-test', { execution_date: '2026-11-28' }]])
    expect(said()).toContain('SITE-3 is sent for approval. You can see it in Sent.')
  })

  it('keeps Send locked while a report failed, and says the value and its limit', async () => {
    await draw('/my-drive-tests?item=1', own)
    type('Drive test date', '28 Nov 2026')
    await giveReports([zip('3701.zip')], D.checkOf(['3G', '4G'], { '4G download, average': 3410 }))
    expect(route().getByRole('heading', { name: '1 item failed' })).toBeInTheDocument()
    expect(route().getAllByText(/4G average download is 3.41 Mbps, needs 5 Mbps/)[0]).toBeInTheDocument()
    expect(screen.getByText('Still needed: 1 passed report')).toBeInTheDocument()
    expect(button('Send for approval')).toBeDisabled()
    await giveReports([zip('3701.zip')])
    expect(button('Send for approval')).toBeEnabled()
  })

  it('refuses the report of another village', async () => {
    await draw('/my-drive-tests?item=1', own)
    type('Drive test date', '28 Nov 2026')
    await giveReports([zip('3701.zip')], refusal(422, 'This report is for village 9999, not 3701.'))
    expect(route().getByRole('heading', { name: 'Report not accepted' })).toBeInTheDocument()
    expect(route().getAllByText(/This report is for village 9999, not 3701\./)[0]).toBeInTheDocument()
    expect(button('Send for approval')).toBeDisabled()
  })

  it.each([['2 Dec 2026', /future/i], ['4 Oct 2026', /on air/i], ['next week', /date/i]])('refuses the date %s', async (text, why) => {
    await draw('/my-drive-tests?item=1', own)
    type('Drive test date', text)
    expect(screen.getByRole('textbox', { name: 'Drive test date' })).toHaveAccessibleDescription(why)
    expect(button('Send for approval')).toBeDisabled()
  })

  it('takes a report with any name when the site has one village', async () => {
    await draw('/my-drive-tests?item=1', own)
    await giveReports([zip('H5318.xlsx')])
    expect(api.put.mock.calls[0][0]).toBe('/work-items/1/villages/10/report')
    expect(route().getByRole('button', { name: 'Remove: گلزار' })).toBeInTheDocument()
  })

  it('asks which village a report is for when its name does not say, one file after another', async () => {
    await draw('/my-drive-tests?item=3', own)
    await giveReports([zip('H5318.xlsx'), zip('report.zip')])
    expect(api.put).not.toHaveBeenCalled()
    const ask = () => within(screen.getByRole('dialog', { name: 'Which village is this report for?' }))
    expect(ask().getByText(/has no village ID/)).toHaveTextContent('H5318.xlsx')
    fireEvent.click(ask().getByRole('button', { name: /رابر/ }))
    await act(() => new Promise((done) => { setTimeout(done, 60) }))
    expect(api.put.mock.calls.map(([path]) => path)).toEqual(['/work-items/3/villages/31/report'])
    expect(ask().getByText(/has no village ID/)).toHaveTextContent('report.zip')
    fireEvent.click(ask().getByRole('button', { name: 'Skip this file' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(api.put).toHaveBeenCalledTimes(1)
  })

  it('asks what changed when a test was sent back, and keeps the earlier report', async () => {
    await draw('/my-drive-tests?item=2', { '/drive-tests/my/queue': [{ ...QUEUE[1], ssv_kept: [20] }] })
    type('Drive test date', '28 Nov 2026')
    expect(screen.getByText('Still needed: comment')).toBeInTheDocument()
    type('What did you change?', 'Drove the north road')
    await press('Send for approval')
    expect(posts(api)).toEqual([['/work-items/2/drive-test', { execution_date: '2026-11-28', comment: 'Drove the north road' }]])
  })

  it('returns a site that cannot be tested, with the reason', async () => {
    await draw('/my-drive-tests?item=1', own)
    await press("Can't test this site?")
    expect(button('Return the site')).toBeDisabled()
    type("Why can't you test this site?", 'Road blocked')
    await press('Return the site')
    expect(posts(api)).toEqual([['/work-items/1/return-to-coordinator', { reason: 'Road blocked' }]])
  })

  it('keeps what was typed for each site, and asks before it is lost', async () => {
    await draw('/my-drive-tests', own)
    type('Drive test date', '28 Nov 2026')
    fireEvent.click(within(list()).getByText('SITE-1').closest('tr'))
    expect(screen.getByRole('textbox', { name: 'Drive test date' })).toHaveValue('')
    fireEvent.click(within(list()).getByText('SITE-2').closest('tr'))
    expect(screen.getByRole('textbox', { name: 'Drive test date' })).toHaveValue('28 Nov 2026')
    await press('Sent')
    expect(screen.getByText('Leave this drive test?')).toBeInTheDocument()
    expect(place()).toBe('/my-drive-tests')
  })

  it('shows the server’s reason and keeps the form', async () => {
    await draw('/my-drive-tests?item=1', own)
    type('Drive test date', '28 Nov 2026')
    await giveReports([zip('3701.zip')])
    api.post.mockRejectedValue(refusal(422, 'The date is before on air'))
    await press('Send for approval')
    expect(screen.getByRole('alert')).toHaveTextContent('The date is before on air')
    expect(screen.getByRole('textbox', { name: 'Drive test date' })).toHaveValue('28 Nov 2026')
  })

  it('locks what was sent', async () => {
    await draw('/my-drive-tests?tab=submitted')
    expect(card('Sent drive test').getByText('Waiting for approval. The reviewer can send it back.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send for approval' })).toBeNull()
  })

  it('keeps every sent test in Sent, with its answer and what the reviewer wrote', async () => {
    await draw('/my-drive-tests?tab=submitted')
    const sent = within(list())
    for (const answer of ['Waiting', 'Approved', 'Sent back']) expect(sent.getAllByText(answer).length).toBeGreaterThan(0)
    await press(sent.getAllByText('Sent back')[0].closest('tr'))
    expect(await screen.findByText(/Route coverage incomplete/)).toBeInTheDocument()
  })
})

describe('My health check', () => {
  const TASKS = W.myAssignments[0].tasks.filter((task) => !task.overall_result)

  it('has only the sites without a result, and what their batch still needs', async () => {
    await draw('/my-health-check')
    expect(rows()).toHaveLength(TASKS.length)
    expect(screen.getByText('HC-27NOV-05', { selector: 'p b' }).closest('p')).toHaveTextContent('HC-27NOV-05 7 of 12 sites sent')
    expect(screen.getByText('Still needed: 2G, 4G')).toBeInTheDocument()
  })

  it('needs a comment on what is not normal, then sends every technology', async () => {
    await draw(`/my-health-check?task=${TASKS[1].id}`)
    const result = (tech, name) => fireEvent.click(within(screen.getByRole('group', { name: `${tech} result` })).getByRole('button', { name }))
    result('2G', 'Normal')
    result('4G', 'Not normal')
    expect(button('Send result')).toBeDisabled()
    type('What is wrong on 4G?', ' No power ')
    await press('Send result')
    expect(posts(api)).toEqual([[`/hc/tasks/${TASKS[1].id}/result`, { technology_results: [
      { technology: '2G', result: 'Normal', comment: null }, { technology: '4G', result: 'NotNormal', comment: 'No power' },
    ] }]])
    expect(said()).toContain(`${TASKS[1].site_code} sent: not ready`)
  })

  it('says what was wrong when the site is checked again', async () => {
    const again = [{ ...W.myAssignments[0], tasks: [{ ...TASKS[0], round_no: 2 }] }]
    await draw('/my-health-check', { '/hc/my/assignments': again })
    expect(await screen.findByRole('note')).toHaveTextContent('Rejected: 4G not normal')
    expect(screen.getByRole('note')).toHaveTextContent('Fixed by Managed Service')
  })

  it('takes the filled Excel file of the batch', async () => {
    await draw('/my-health-check')
    api.post.mockResolvedValue({ data: { sites_applied: 5 } })
    fireEvent.change(screen.getByLabelText('The filled Excel file'), { target: { files: [new File(['x'], 'filled.xlsx')] } })
    await waitFor(() => expect(said()).toContain('5 results read from the file'))
    expect(posts(api)[0][0]).toBe('/hc/assignments/1/upload')
  })

  it('locks what was sent', async () => {
    await draw('/my-health-check?view=sent')
    expect(rows()).toHaveLength(8)
    expect(card('Result').getByText(/^Locked\./)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send result' })).toBeNull()
  })
})

describe('My submissions', () => {
  const whole = D.mySubmissions.sites.filter((s) => s.submitted === s.total)

  it('counts the sites in the list, and those that went to ICT', async () => {
    await draw('/my-submissions')
    expect(rows()).toHaveLength(26)
    const tally = document.querySelector('.dta-tally')
    expect(tally).toHaveTextContent('26 sites in the list')
    expect(tally).toHaveTextContent(`${whole.length} submitted`)
    expect(tally).toHaveTextContent(`${26 - whole.length} not submitted`)
  })

  it('has the submitted and the others apart, in the address', async () => {
    await draw('/my-submissions')
    await press('Submitted')
    expect(place()).toBe('/my-submissions?view=yes')
    expect(rows()).toHaveLength(whole.length)
    await press('Not submitted')
    expect(rows()).toHaveLength(26 - whole.length)
  })

  it('tells of a site which villages went, and offers nothing to change', async () => {
    const part = D.mySubmissions.sites.find((s) => s.submitted && s.submitted < s.total)
    await draw(`/my-submissions?q=${part.site_code}`)
    const details = card(`Submission of ${part.site_code}`)
    expect(details.getAllByText('Submitted')).toHaveLength(part.submitted)
    expect(details.getAllByText('Not submitted')).toHaveLength(part.total - part.submitted)
    expect(details.getByText('The next batch is due in 3 days. Nothing for you to do.')).toBeInTheDocument()
    expect(details.getAllByRole('button')).toHaveLength(1) // its history
  })
})

describe('every page', () => {
  it.each([
    ['/my-drive-tests', '/drive-tests/my/queue', [], 'No drive tests to do'],
    ['/my-drive-tests?tab=submitted', '/drive-tests/my/queue', [], 'No drive tests sent yet'],
    ['/my-health-check', '/hc/my/assignments', [], 'No health checks to do'],
    ['/my-submissions', '/submissions/mine', { sites: [], submitted: 0, next_batch_in: null }, 'Nothing in the submission list'],
  ])('%s says when it is empty', async (address, path, data, title) => {
    await draw(address, { [path]: data })
    expect(screen.getByText(title)).toBeInTheDocument()
  })

  it.each(['/my-drive-tests', '/my-health-check', '/my-submissions'])('%s has no accessibility problems', async (address) => {
    await draw(address)
    expect(await accessibilityProblems()).toBe('')
  }, 20000)
})

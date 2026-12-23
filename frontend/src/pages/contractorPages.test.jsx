// The contractor's own pages (UEP-83): Health check, Drive tests and
// Submissions.
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as D from '../../e2e/dtAppFixtures.js'
import * as W from '../../e2e/workFixtures.js'
import { accessibilityProblems, card, codes, headers, list, open, place, posts, press, refusal, rows, said, serve, type } from '../test/dtAppApi'

vi.mock('../api/client', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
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
const pdf = (name) => new File(['%PDF'], name, { type: 'application/pdf' })
const giveReports = (...files) => fireEvent.change(screen.getByLabelText('SSV report files'), { target: { files } })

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
    expect(headers()).toEqual(['Site', 'Villages', 'Province', 'Technology', 'Due'])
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
    expect(screen.getByText('Still needed: date and 2 reports')).toBeInTheDocument()
    expect(button('Send for approval')).toBeDisabled()
    type('Drive test date', '28/11/2026')
    giveReports(pdf('SSV_3703.pdf'), pdf('SSV_3704.pdf'))
    expect(screen.getByText('You cannot change it after sending')).toBeInTheDocument()
    await press('Send for approval')
    const [path, body] = api.post.mock.calls[0]
    expect(path).toBe('/work-items/3/drive-test/upload')
    expect(body.get('execution_date')).toBe('2026-11-28')
    expect(body.getAll('files').map((f) => f.name)).toEqual(['SSV_3703.pdf', 'SSV_3704.pdf'])
    expect(said()).toContain('SITE-3 sent for approval')
  })

  it.each([['2 Dec 2026', /future/i], ['4 Oct 2026', /on air/i], ['next week', /date/i]])('refuses the date %s', async (text, why) => {
    await draw('/my-drive-tests?item=1', own)
    type('Drive test date', text)
    expect(screen.getByRole('textbox', { name: 'Drive test date' })).toHaveAccessibleDescription(why)
    expect(button('Send for approval')).toBeDisabled()
  })

  it('says which file has no village, and takes it on its village', async () => {
    await draw('/my-drive-tests?item=1', own)
    giveReports(pdf('report.pdf'))
    expect(screen.getByRole('alert')).toHaveTextContent('No village ID in the name of report.pdf')
    fireEvent.click(button('Add file, village 3701'))
    giveReports(pdf('report.pdf'))
    expect(button('Remove the report of village 3701')).toBeInTheDocument()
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
    giveReports(pdf('3701.pdf'))
    api.post.mockRejectedValue(refusal(422, 'The file is not a PDF'))
    await press('Send for approval')
    expect(screen.getByRole('alert')).toHaveTextContent('The file is not a PDF')
    expect(screen.getByRole('textbox', { name: 'Drive test date' })).toHaveValue('28 Nov 2026')
  })

  it('locks what was sent', async () => {
    await draw('/my-drive-tests?tab=submitted')
    expect(card('Sent drive test').getByText('Waiting for approval. The reviewer can send it back.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send for approval' })).toBeNull()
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
    ['/my-drive-tests?tab=submitted', '/drive-tests/my/queue', [], 'Nothing is waiting for approval'],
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

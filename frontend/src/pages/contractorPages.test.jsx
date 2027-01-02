// The contractor's own pages (UEP-83): Health check and Drive tests.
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

const draw = (address, own) => {
  serve(api, own)
  return open(address, { '/my-health-check': <MyHealthCheck />, '/my-drive-tests': <MyDriveTests /> })
}
const button = (name) => screen.getByRole('button', { name })
const zip = (name) => new File(['PK'], name, { type: 'application/zip' })
/** What the server answers for each village of the ZIP: a check, or what is wrong with it. */
const answered = (answers) => answers.map(([village_id, found]) => (typeof found === 'string' ? { village_id, error: found, check: null } : { village_id, error: null, check: found }))
/** Lets every part, and the check of them, be answered. */
function serveZip(...answers) {
  api.post.mockImplementation((path) => {
    if (path.endsWith('/parts')) return Promise.resolve({ data: { part: 'a'.repeat(64) } })
    if (!path.endsWith('/site-zip')) return Promise.resolve({ data: {} })
    const next = answers.length > 1 ? answers.shift() : answers[0]
    return next instanceof Error ? Promise.reject(next) : Promise.resolve({ data: { villages: answered(next) } })
  })
}
const settle = () => act(() => new Promise((done) => { setTimeout(done, 60) }))
async function giveZip(file = zip('site.zip')) {
  await act(async () => { fireEvent.change(screen.getByLabelText('Site ZIP file'), { target: { files: [file] } }) })
  await settle()
}
const upload = () => within(screen.getByRole('region', { name: 'Upload' }))
const sends = () => posts(api).filter(([path]) => !path.includes('site-zip'))

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-01T09:00:00Z') })
})
afterEach(() => vi.useRealTimers())

const sendButton = () => screen.queryByRole('button', { name: 'Send for approval' })

describe('The batches of drive tests', () => {
  const codesOf = () => rows().map((row) => row.querySelector('.dta-code').textContent)

  it('opens with the batches: the ones that owe something first, then the finished', async () => {
    await draw('/my-drive-tests')
    expect(headers()).toEqual(['Batch', 'Assigned', 'Sites', 'Sent', 'To do', 'Due'])
    expect(codesOf()).toEqual(['DT-901', 'DT-905', 'DT-906', 'DT-880'])
    expect(within(rows()[1]).getByText('New villages from CPM')).toBeInTheDocument()
    expect(await accessibilityProblems()).toBe('')
  })

  it('opens one batch to its own sites, and goes back', async () => {
    await draw('/my-drive-tests')
    await press('DT-901')
    expect(place()).toBe('/my-drive-tests?batch=901&tab=todo')
    expect(screen.getByRole('heading', { name: 'Drive tests, batch DT-901' })).toBeInTheDocument()
    expect(codes()).toEqual(['KR-0001', 'KR-0002'])
    await press('Sent')
    expect(rows()).toHaveLength(2)
    expect(screen.getByRole('link', { name: 'All batches' })).toHaveAttribute('href', '/my-drive-tests')
  })

  it('says why a tested site is here again, and who pays', async () => {
    await draw('/my-drive-tests?batch=905')
    expect(screen.getByRole('note')).toHaveTextContent('CPM added 4 villages. Test only these villages.')
    expect(screen.getByRole('note')).toHaveTextContent('New PO for 1 village.')
    expect(screen.getByText('Tested before, nothing to do: 2 villages')).toBeInTheDocument()
  })
})

describe('The file of a health check', () => {
  it('is sent when it is chosen, and can be removed', async () => {
    await draw('/my-health-check')
    api.put.mockResolvedValue({ data: { name: 'photos.zip', size: 2 } })
    const field = screen.getByLabelText('File for the whole site')
    await act(async () => { fireEvent.change(field, { target: { files: [zip('photos.zip')] } }) })
    expect(api.put.mock.calls[0][0]).toMatch(/^\/hc\/tasks\/\d+\/file$/)
    api.delete.mockResolvedValue({})
    await press('Remove photos.zip')
    expect(api.delete).toHaveBeenCalled()
    expect(screen.getByLabelText('File for the whole site')).toBeInTheDocument()
  })
})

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
  /** The queue with every report of site n already passed: the date and Send are there. */
  const passedOn = (n) => ({ '/drive-tests/my/queue': QUEUE.map((row) => (row.work_item_id === n ? { ...row, ssv_ready: row.villages.map((v) => ({ village_id: v.id, name: 'a.zip', size: 100, check: D.checkOf(['3G', '4G']) })) } : row)) })
  const form = () => card('Drive test form')

  it('puts the late sites first and opens the first', async () => {
    await draw('/my-drive-tests?tab=todo', own)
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

  it('sends the ZIP in parts, then the date once every village passed', async () => {
    await draw('/my-drive-tests?item=3', own)
    expect(upload().getByText('Upload site ZIP or RAR')).toBeInTheDocument()
    expect(sendButton()).toBeNull()
    serveZip([[30, D.checkOf(['3G', '4G'])], [31, D.checkOf(['3G', '4G'])]])
    await giveZip()
    expect(posts(api).map(([path]) => path)).toEqual(['/work-items/3/site-zip/parts', '/work-items/3/site-zip'])
    expect(upload().getByText('All 2 villages passed')).toBeInTheDocument()
    type('Drive test date', '28/11/2026')
    await press('Send for approval')
    expect(sends()).toEqual([['/work-items/3/drive-test', { execution_date: '2026-11-28' }]])
    expect(said()).toContain('SITE-3 is sent for approval. You can see it in Sent.')
  })

  it('keeps the date and Send away while a KPI failed, and shows its value beside the limit', async () => {
    await draw('/my-drive-tests?item=1', own)
    serveZip([[10, D.checkOf(['3G', '4G'], { '4G download, average': 3410 })]], [[10, D.checkOf(['3G', '4G'])]])
    await giveZip()
    expect(upload().getByText('4G download failed')).toBeInTheDocument()
    const result = within(screen.getByRole('region', { name: 'KPI result' }))
    expect(result.getByText('3.41')).toBeInTheDocument()
    expect(sendButton()).toBeNull()
    await giveZip()
    expect(sendButton()).toBeEnabled()
  })

  it('says what is wrong with a village, and how to fix it', async () => {
    await draw('/my-drive-tests?item=1', own)
    serveZip([[10, 'KML folder missing']])
    await giveZip()
    expect(upload().getByText('KML folder missing')).toBeInTheDocument()
    await press('How to fix')
    expect(screen.getByText(/Add the folder with its files/)).toBeInTheDocument()
  })

  it('shows why a ZIP was refused', async () => {
    await draw('/my-drive-tests?item=1', own)
    serveZip(refusal(422, 'ICT folder missing'))
    await giveZip()
    expect(upload().getByText('ICT folder missing')).toBeInTheDocument()
    expect(sendButton()).toBeNull()
  })

  it('takes no file but a ZIP', async () => {
    await draw('/my-drive-tests?item=1', own)
    await giveZip(new File(['x'], 'report.xlsx'))
    expect(upload().getByText('Not a ZIP or RAR file')).toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
  })

  it('goes on from where the connection was lost', async () => {
    await draw('/my-drive-tests?item=1', own)
    serveZip(new Error('Network Error'), [[10, D.checkOf(['3G', '4G'])]])
    await giveZip()
    expect(upload().getByText('Connection lost')).toBeInTheDocument()
    await press('Continue upload')
    await settle()
    expect(posts(api).filter(([path]) => path.endsWith('/parts'))).toHaveLength(1)
    expect(upload().getByText('The village passed')).toBeInTheDocument()
  })

  it('shows the reports the server already holds', async () => {
    const ready = [{ village_id: 10, name: 'Gel.zip', size: 100, check: D.checkOf(['3G', '4G']) }]
    await draw('/my-drive-tests?item=1', { '/drive-tests/my/queue': [{ ...QUEUE[0], ssv_ready: ready }] })
    expect(upload().getByText('The village passed')).toBeInTheDocument()
  })

  it('asks what changed when a test was sent back, and keeps the earlier report', async () => {
    await draw('/my-drive-tests?item=2', { '/drive-tests/my/queue': [{ ...QUEUE[1], ssv_kept: [20] }] })
    type('Drive test date', '28 Nov 2026')
    await press('Send for approval')
    expect(screen.getByText('Write a comment')).toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
    type('What did you change?', 'Drove the north road')
    await press('Send for approval')
    expect(sends()).toEqual([['/work-items/2/drive-test', { execution_date: '2026-11-28', comment: 'Drove the north road' }]])
  })

  it.each([['2 Dec 2026', /future/i], ['4 Oct 2026', /on air/i], ['next week', /date/i]])('refuses the date %s', async (text, why) => {
    await draw('/my-drive-tests?item=1', passedOn(1))
    type('Drive test date', text)
    expect(screen.getByRole('textbox', { name: 'Drive test date' })).toHaveAccessibleDescription(why)
    await press('Send for approval')
    expect(api.post).not.toHaveBeenCalled()
  })

  it('returns a site that cannot be tested, with the reason', async () => {
    await draw('/my-drive-tests?item=1', own)
    await press('Report a problem')
    expect(button('Return the site')).toBeDisabled()
    type('Problem', 'Road blocked')
    await press('Return the site')
    expect(posts(api)).toEqual([['/work-items/1/return-to-coordinator', { reason: 'Road blocked' }]])
  })

  it('keeps what was typed for each site, and asks before it is lost', async () => {
    await draw('/my-drive-tests?tab=todo', passedOn(2))
    type('Drive test date', '28 Nov 2026')
    fireEvent.click(within(list()).getByText('SITE-1').closest('tr'))
    expect(screen.queryByRole('textbox', { name: 'Drive test date' })).toBeNull()
    fireEvent.click(within(list()).getByText('SITE-2').closest('tr'))
    expect(screen.getByRole('textbox', { name: 'Drive test date' })).toHaveValue('28 Nov 2026')
    await press('Sent')
    expect(screen.getByText('Leave this drive test?')).toBeInTheDocument()
    expect(place()).toBe('/my-drive-tests?tab=todo')
  })

  it('shows the server’s reason and keeps the form', async () => {
    await draw('/my-drive-tests?item=1', own)
    serveZip([[10, D.checkOf(['3G', '4G'])]])
    await giveZip()
    type('Drive test date', '28 Nov 2026')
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

describe('every page', () => {
  it.each([
    ['/my-drive-tests', '/assignments/drive-tests/mine', [], 'No drive tests to do'],
    ['/my-drive-tests?tab=todo', '/drive-tests/my/queue', [], 'No drive tests to do'],
    ['/my-drive-tests?tab=submitted', '/drive-tests/my/queue', [], 'No drive tests sent yet'],
    ['/my-health-check', '/hc/my/assignments', [], 'No health checks to do'],
  ])('%s says when it is empty', async (address, path, data, title) => {
    await draw(address, { [path]: data })
    expect(screen.getByText(title)).toBeInTheDocument()
  })

  it.each(['/my-drive-tests?tab=todo', '/my-health-check'])('%s has no accessibility problems', async (address) => {
    await draw(address)
    expect(await accessibilityProblems()).toBe('')
  }, 20000)
})

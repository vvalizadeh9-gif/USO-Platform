// Health check and Drive test, the staff pages (UEP-83): assign, decide on
// results, review drive tests, the problematic basket, and history.
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { driveTestBatches } from '../../../e2e/assignFixtures.js'
import * as D from '../../../e2e/dtAppFixtures.js'
import * as W from '../../../e2e/workFixtures.js'
import { logAction } from '../../lib/actionLog'
import { accessibilityProblems, card, codes, headers, list, open, place, posts, press, refusal, rows, said, serve, type } from '../../test/dtAppApi'

vi.mock('../../api/client', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
const role = vi.hoisted(() => ({ name: 'PM', access: undefined }))
vi.mock('../../context/AuthContext', () => ({ useAuth: () => globalThis.withSeededAccess({ user: { id: 7, role: { name: role.name }, access: role.access } }) }))

const api = (await import('../../api/client')).default
const HealthCheck = (await import('../HealthCheck')).default
const DriveTest = (await import('../DriveTest')).default

const draw = (address, own) => {
  serve(api, own)
  return open(address, { '/health-check': <HealthCheck />, '/drive-test': <DriveTest /> })
}
const button = (name) => screen.getByRole('button', { name })
const tick = (code) => fireEvent.click(screen.getByRole('checkbox', { name: `Select ${code}` }))

beforeEach(() => {
  vi.resetAllMocks()
  sessionStorage.clear()
  role.name = 'PM'
  role.access = undefined
})

describe('Assign', () => {
  it('lists the sites that wait, the longest first, and the late ones on request', async () => {
    await draw('/health-check')
    expect(headers()).toEqual(['Site', 'Villages', 'Province', 'Site type', 'Waiting'])
    expect(screen.getByRole('columnheader', { name: /Waiting/ })).toHaveAttribute('aria-sort', 'descending')
    const waits = W.hcBasket.slice(0, 40).map((row) => row.days_waiting)
    const late = waits.filter((days) => days > 14).length
    expect(rows()).toHaveLength(40)
    await press(`Show only the ${late} late`)
    expect(rows()).toHaveLength(late)
    await press('Clear all filters')
    expect(rows()).toHaveLength(40)
  })

  it('keeps every assignment: to whom, by whom, its sites, and what came back', async () => {
    await draw('/health-check')
    await press('History')
    expect(place()).toBe('/health-check?tab=assign&view=history')
    const table = () => within(screen.getByRole('table', { name: 'Health check assignments' }))
    const batches = () => table().getAllByRole('row').slice(1)
    expect(table().getAllByRole('columnheader').map((head) => head.textContent)).toEqual(['Batch', 'Date', 'Contractor', 'Sites', 'Result', 'Aging'])
    expect(batches()).toHaveLength(30)
    expect(batches()[0]).toHaveTextContent('3 days')
    const batch = () => card(/^Batch HC-/)
    expect(batch().getByText('assigned by Sara PM')).toBeInTheDocument()
    // What is not normal stands open, with its reason.
    expect(batch().getByRole('button', { name: /^Not normal/ })).toHaveAttribute('aria-expanded', 'true')
    expect(batch().getByText('Transmission link down')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: 'Find a site or village in this list' }), { target: { value: 'HC4-2' } })
    await waitFor(() => expect(batches()).toHaveLength(1))
    expect(card('Batch HC-16OCT-04').getByRole('button', { name: /^Normal/ })).toBeInTheDocument()
  })

  it('suggests the contractor who checked the site before, and assigns with Undo', async () => {
    await draw('/health-check')
    api.post.mockResolvedValue({ data: { id: 88 } })
    expect(button('Assign')).toBeDisabled()
    tick('SITE-10009')
    const before = screen.getByRole('radio', { checked: true })
    expect(before).toHaveAccessibleName(/^پارس تل, holds .*, checked before$/)
    await press(/^Assign 1 to پارس تل$/)
    expect(posts(api)).toEqual([['/hc/assignments', { contractor_id: 4, work_item_ids: [10] }]])
    expect(said()).toContain('1 site assigned to پارس تل')
    await press('Undo')
    expect(posts(api)[1][0]).toBe('/hc/assignments/88/undo')
    expect(said()).toContain('Undone')
  })

  it('lets another contractor be chosen, by keyboard too', async () => {
    await draw('/drive-test')
    api.post.mockResolvedValue({ data: { batch_id: 'b7' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' }))
    expect(screen.getByRole('radio', { checked: true })).toBeInTheDocument()
    const first = screen.getAllByRole('radio')[0]
    first.focus()
    fireEvent.keyDown(first, { key: 'ArrowDown' })
    const chosen = screen.getAllByRole('radio')[1]
    expect(chosen).toBeChecked()
    await press(/^Assign 38 to/)
    expect(posts(api)[0]).toEqual(['/work-items/assign', expect.objectContaining({ assignment_type: 'official', work_item_ids: expect.any(Array) })])
    expect(posts(api)[0][1].work_item_ids).toHaveLength(38)
  })

  it('says when it is too late to undo', async () => {
    await draw('/health-check')
    api.post.mockResolvedValueOnce({ data: { id: 88 } }).mockRejectedValueOnce(refusal(409, 'gone'))
    tick('SITE-10001')
    await press(/^Assign 1 to/)
    await press('Undo')
    expect(said()).toContain('It is too late to undo this.')
  })

  it('keeps the ticks and says why when the server refuses', async () => {
    await draw('/health-check')
    api.post.mockRejectedValue(refusal(409, 'SITE-10001 was assigned a moment ago'))
    tick('SITE-10001')
    const reads = api.get.mock.calls.filter(([url]) => url === '/hc/basket').length
    await press(/^Assign 1 to/)
    expect(screen.getByRole('alert')).toHaveTextContent('SITE-10001 was assigned a moment ago')
    expect(api.get.mock.calls.filter(([url]) => url === '/hc/basket')).toHaveLength(reads + 1)
  })

  it('finds a site by its village, and says when nothing matches', async () => {
    await draw('/health-check')
    const find = screen.getByRole('combobox', { name: 'Find a site or village in this list' })
    fireEvent.change(find, { target: { value: 'روستای 5-2' } })
    expect(codes()).toEqual(['SITE-10005'])
    fireEvent.change(find, { target: { value: 'nothing like it' } })
    expect(screen.getByText('No sites match these filters.')).toBeInTheDocument()
  })

  it('marks a site a contractor returned, with the reason', async () => {
    await draw('/drive-test')
    expect(screen.getAllByText('Returned')[0]).toHaveAttribute('title', 'راه بسته است')
  })

  it('is read only at See, and closed when it is Off', async () => {
    role.access = { features: { hc_assign: 'view' } }
    await draw('/health-check')
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.queryByRole('radio')).toBeNull()
    expect(rows()).toHaveLength(40)
    cleanup()
    role.access = { features: { hc_results: 'view' } }
    await draw('/health-check')
    expect(screen.getByText("You don't have access to this page")).toBeInTheDocument()
  })
})

describe('Results', () => {
  const group = (name) => card(name)
  /** Every site to decide starts ticked: keeps only these. */
  const tickOnly = (kind, ...sites) => {
    fireEvent.click(group(kind).getByRole('checkbox', { name: `Select all: ${kind}` }))
    sites.forEach(tick)
  }

  it('opens the first batch, and says what was wrong', async () => {
    await draw('/health-check?tab=checks')
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true')
    expect(within(group('Not normal').getAllByRole('listitem')[0]).getByText('Transmission link down')).toBeInTheDocument()
    expect(api.get).toHaveBeenCalledWith('/hc/batches', { params: { status: 'to_decide' } })
  })

  it('confirms the ticked normal sites as ready for a drive test, with Undo', async () => {
    await draw('/health-check?tab=checks')
    api.post.mockResolvedValue({ data: { batch_id: 'c1' } })
    tickOnly('Normal', 'HC1-0', 'HC1-2')
    await press('Send 2 to drive test')
    expect(posts(api)).toEqual([['/hc/results/confirm', { task_ids: [100, 102] }]])
    expect(said()).toContain('2 sites sent to drive test')
    await press('Undo')
    expect(posts(api)[1][0]).toBe('/hc/results/confirm/c1/undo')
  })

  it('cannot confirm a site that is not normal; its problem is picked already', async () => {
    await draw('/health-check?tab=checks')
    expect(group('Not normal').queryByRole('button', { name: /to drive test$/ })).toBeNull()
    await press('Send 1 to problematic')
    expect(screen.getByText('What is the problem of HC1-1?')).toBeInTheDocument()
    expect(button('Managed Service')).toHaveAttribute('aria-pressed', 'true')
    await press('Temp Power')
    await press('Send 1 site')
    expect(posts(api)).toEqual([['/hc/results/review-bulk', { task_ids: [101], problem_categories: expect.arrayContaining(['Temp Power', 'Managed Service']) }]])
  })

  it('needs a problem before it sends', async () => {
    await draw('/health-check?tab=checks')
    tickOnly('Normal', 'HC1-0')
    await press('Send to problematic')
    expect(button('Send 1 site')).toBeDisabled()
    await press('Cancel')
    expect(button('Send 1 to drive test')).toBeEnabled()
  })

  it('opens another batch from the list and keeps it in the address', async () => {
    await draw('/health-check?tab=checks')
    await press(screen.getAllByRole('option')[3])
    expect(place()).toBe('/health-check?tab=checks&batch=4')
    expect(card('Batch HC-16OCT-04').getByText('HC4-1')).toBeInTheDocument()
  })

  it('has nothing to tick when a batch has nothing to decide, or at See', async () => {
    role.access = { features: { hc_results: 'view' } }
    await draw('/health-check?tab=checks')
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.queryByRole('button', { name: /to drive test$/ })).toBeNull()
  })
})

describe('Review drive tests', () => {
  const first = () => rows()[0].querySelector('.dta-code').textContent

  it('shows the open test with its KPIs, its dates and its report', async () => {
    await draw('/drive-test?tab=tests')
    const code = first()
    const test = D.driveTests('http://x/?tab=review').rows.find((row) => row.site_code === code)
    const details = card('Drive test')
    expect(details.getByRole('heading', { name: code })).toBeInTheDocument()
    expect(details.getByText(test.contractor)).toBeInTheDocument()
    expect(details.getAllByText(/^\d of \d passed$/).length).toBeGreaterThan(0)
    expect(details.getByText('Tested')).toBeInTheDocument()
    expect(details.getByRole('button', { name: 'Report of this village' })).toBeInTheDocument()
  })

  it('confirms it as drive-tested', async () => {
    await draw('/drive-test?tab=tests')
    const code = first()
    const test = D.driveTests('http://x/?tab=review').rows.find((row) => row.site_code === code)
    await press('Confirm drive-tested')
    expect(posts(api)).toEqual([[`/drive-tests/${test.drive_test_id}/coordinator-review`, { decision: 'Approved', comment: null }]])
    expect(said()).toContain(`${code} confirmed as drive-tested`)
  })

  it('sends it back only with a reason, and a note where the reason asks for one', async () => {
    await draw('/drive-test?tab=tests', { '/reasons/dt-send-back': [{ id: 1, label: 'Wrong site', needs_note: false }, { id: 2, label: 'Other', needs_note: true }] })
    await press('Send back')
    expect(button(/^Send back as round \d$/)).toBeDisabled()
    fireEvent.click(screen.getByRole('radio', { name: 'Other' }))
    expect(button(/^Send back as round \d$/)).toBeDisabled()
    type('What is wrong?', 'No date on the report')
    await press(/^Send back as round \d$/)
    expect(posts(api)[0][1]).toEqual({ decision: 'Returned', comment: 'Other: No date on the report' })
  })

  it('decides on several at once, and one can be dropped', async () => {
    await draw('/drive-test?tab=tests')
    const [a, b, c] = codes()
    ;[a, b, c].forEach(tick)
    expect(screen.getByText('3 sites selected')).toBeInTheDocument()
    await press(`Remove ${b}`)
    await press('Confirm 2 as drive-tested')
    expect(api.post).toHaveBeenCalledTimes(2)
    expect(said()).toContain('2 sites confirmed as drive-tested')
  })

  it('leaves what is with contractors to the batches', async () => {
    await draw('/drive-test?tab=tests&view=with')
    expect(place()).toBe('/drive-test?tab=assign&view=history')
  })

  it('has the reviewed drive tests in its History', async () => {
    await draw('/drive-test?tab=done')
    expect(place()).toBe('/drive-test?tab=tests&view=history')
    expect(within(rows()[0]).getByText('Sent back')).toBeInTheDocument()
  })
})

describe('Drive test assignment history', () => {
  const batches = () => within(screen.getByRole('table', { name: 'Drive test assignments' })).getAllByRole('row').slice(1)

  it('keeps every assignment, and says what became of each site', async () => {
    await draw('/drive-test')
    await press('History')
    expect(place()).toBe('/drive-test?tab=assign&view=history')
    expect(batches()).toHaveLength(18)
    expect(card('Batch DT-900').getByText('assigned by Sara Karimi')).toBeInTheDocument()
    await press(batches()[3])
    const batch = card('Batch DT-897')
    for (const words of [/^Sent back/, /^Waiting/, /^Tested/]) expect(batch.getByRole('button', { name: words })).toBeInTheDocument()
    expect(batch.getAllByText('Road is closed').length).toBeGreaterThan(0)
    expect(await accessibilityProblems()).toBe('')
  })

  it('finds the assignments of a site', async () => {
    await draw('/drive-test?tab=assign&view=history')
    fireEvent.change(screen.getByRole('combobox', { name: 'Find a site or village in this list' }), { target: { value: driveTestBatches[4].sites[0].site_code } })
    await waitFor(() => expect(batches().length).toBeLessThan(18))
    expect(batches().map((row) => row.textContent).join()).toContain('DT-896')
  })

  it('says when nothing is assigned yet', async () => {
    await draw('/drive-test?tab=assign&view=history', { '/assignments/drive-tests': [] })
    expect(screen.getByText('No assignments yet')).toBeInTheDocument()
  })
})

describe('Problem sites in Review', () => {
  const problem = () => card('Problem of SITE-70000')

  it('lists who has each problem and for how long, ten on a page, with its words and its file', async () => {
    await draw('/health-check?tab=checks&view=teams')
    expect(headers()).toEqual(['Site', 'Now with', 'With them', 'In total', 'Moves'])
    expect(rows()).toHaveLength(10)
    expect(problem().getByText('برق سایت قطع است')).toBeInTheDocument()
    expect(problem().getByRole('button', { name: /site-photos.zip/ })).toBeInTheDocument()
    await press('Next')
    expect(screen.getByText('11 to 20 of 28')).toBeInTheDocument()
  })

  it('shows the journey, person by person', async () => {
    await draw('/health-check?tab=checks&view=teams')
    const journey = card('Journey of SITE-70000')
    expect(journey.getByText('20 days in total')).toBeInTheDocument()
    expect(journey.getByText('این مورد مربوط به برق است')).toBeInTheDocument()
    expect(journey.getByText(/^Now with /)).toBeInTheDocument()
  })

  it('has the whole history of the site: rejected, fixed, checked again', async () => {
    await draw('/health-check?tab=checks&view=teams')
    await press(problem().getByRole('button', { name: /history/i }))
    const story = within(await screen.findByRole('dialog'))
    expect(story.getByText('Rejected: 2G not normal')).toBeInTheDocument()
    expect(story.getByText('Fixed by Managed Service')).toBeInTheDocument()
    expect(story.getByText('Health check, round 2')).toBeInTheDocument()
  })

  it('confirms that a problem is fixed', async () => {
    await draw('/health-check?tab=checks&view=yours')
    expect(codes()).toEqual(['SITE-70002', 'SITE-70003'])
    expect(screen.getByRole('note')).toHaveTextContent('Managed Service says it is fixed')
    api.post.mockResolvedValue({ data: { returned_to_basket: true } })
    await press('Confirm as fixed')
    expect(posts(api)).toEqual([['/hc/fixes/3/close', { note: '' }]])
    expect(said()).toContain('SITE-70002 confirmed as fixed, back to the health check assignment')
  })

  it('sends one that is not fixed back to its team, with the reason', async () => {
    await draw('/health-check?tab=checks&view=yours')
    await press('Not fixed')
    expect(button('Send')).toBeDisabled()
    type('What is not fixed yet?', ' 4G is still down ')
    await press('Send')
    expect(posts(api)).toEqual([['/hc/fixes/3/send', { to_category: 'Managed Service', comment: '4G is still down' }]])
    expect(said()).toContain('SITE-70002 is now with Managed Service')
  })

  it('sends a problem to any team, with or without a comment', async () => {
    await draw('/health-check?tab=checks&view=teams')
    await press('Send to a team')
    expect(button('Send')).toBeDisabled()
    fireEvent.click(screen.getByRole('radio', { name: 'CPG Project' }))
    await press('Send')
    expect(posts(api)).toEqual([['/hc/fixes/1/send', { to_category: 'CPG Project', comment: '' }]])
  })

  it('lists the sites that moved three times or more', async () => {
    await draw('/health-check?tab=checks&view=moved')
    expect(codes()).toEqual(['SITE-70000', 'SITE-70001'])
  })

  it.each([['remediation', 'teams'], ['reroutes', 'yours']])('opens the older address of %s', async (tab, view) => {
    await draw(`/health-check?tab=${tab}`)
    expect(place()).toBe(`/health-check?tab=checks&view=${view}`)
  })

  it('is not there for a coordinator who is not the one chosen in Admin', async () => {
    role.name = 'Coordinator'
    await draw('/health-check?tab=checks')
    expect(screen.queryByText('With fix teams')).toBeNull()
    expect(api.get.mock.calls.map(([path]) => path)).not.toContain('/hc/queues/remediations')
  })
})

describe('Repeat drive tests', () => {
  it('counts the sites tested twice once, and says why and who has the PO', async () => {
    await draw('/drive-test?tab=repeat')
    expect(screen.getByText('Of them tested twice, counted once').closest('div')).toHaveTextContent('4')
    expect(headers()).toEqual(['Site', 'Province', 'Villages', 'Added by CPM', 'Contractor', 'First test', 'Second test', 'PO', 'Why'])
    expect(rows()).toHaveLength(9)
    expect(screen.getAllByText('New PO')).toHaveLength(5)
  })

  it('sends the finished sites that were left out', async () => {
    await draw('/drive-test?tab=repeat')
    api.post.mockResolvedValue({ data: { sites: 3 } })
    await press('Send 3 sites to assignment')
    expect(posts(api)).toEqual([['/assignments/drive-tests/repeat/missed', undefined]])
    expect(said()).toContain('3 sites sent to the drive test assignment')
  })
})

describe('History', () => {
  it('lists every site, and finds and counts on the server', async () => {
    await draw('/drive-test?tab=history')
    expect(headers()).toEqual(['Site', 'Province', 'Rejected', 'Now', 'Changed'])
    fireEvent.change(screen.getByRole('combobox', { name: 'Find a site or village in this list' }), { target: { value: 'KR1003' } })
    await waitFor(() => expect(codes()).toEqual(['KR1003']))
    expect(api.get).toHaveBeenCalledWith('/hc/sites/history', { params: expect.objectContaining({ q: 'KR1003', offset: 0 }) })
    expect(await screen.findByRole('region', { name: 'History of KR1003' })).toHaveTextContent('Sent to Temp Power')
  })

  it('shows only the sites that were rejected', async () => {
    await draw('/drive-test?tab=history')
    await press(/^Show only the \d+ were rejected$/)
    await waitFor(() => expect(within(list()).queryByText('Never')).toBeNull())
  })

  it('leaves the past of one step to its own page', async () => {
    await draw('/drive-test?tab=history&view=checks')
    expect(place()).toBe('/health-check?tab=checks&view=done')
  })

  it('has the past problems in Resolved', async () => {
    await draw('/health-check?tab=checks')
    await press('Resolved')
    expect(within(rows()[0]).getByText('Temp Power')).toBeInTheDocument()
  })

  it('keeps what you did, with Undo', async () => {
    logAction({ label: '3 sites assigned to پیشرو فن', undoUrl: '/hc/assignments/5/undo' })
    await draw('/drive-test?tab=history&view=mine')
    const last = () => within(rows()[0])
    expect(last().getByText('3 sites assigned to پیشرو فن')).toBeInTheDocument()
    await press(last().getByRole('button', { name: 'Undo' }))
    expect(posts(api)).toEqual([['/hc/assignments/5/undo', undefined]])
    expect(last().getByText('Undone')).toBeInTheDocument()
  })
})

describe('every page', () => {
  const PAGES = ['/health-check', '/health-check?tab=checks', '/health-check?tab=checks&view=teams', '/drive-test', '/drive-test?tab=tests', '/drive-test?tab=repeat', '/drive-test?tab=history']

  it.each(PAGES)('%s has no accessibility problems', async (address) => {
    await draw(address)
    expect(await accessibilityProblems()).toBe('')
  }, 20000)

  it.each([
    ['/health-check', '/hc/basket', 'Nothing to assign'],
    ['/health-check?tab=checks&view=teams', '/hc/queues/remediations', 'No sites with the fix teams'],
    ['/drive-test', '/hc/queues/dt-assignment', 'Nothing to assign'],
  ])('%s says when nothing waits', async (address, path, title) => {
    await draw(address, { [path]: [] })
    expect(screen.getByText(title)).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('says when a list cannot be read, and reads it again', async () => {
    await draw('/health-check', { '/hc/basket': refusal(500, 'no') })
    serve(api)
    await press(/Try again|Retry/)
    expect(rows()).toHaveLength(40)
  })

  it('opens the history of a site from its code', async () => {
    await draw('/drive-test')
    const code = codes()[0]
    await press(rows()[0].querySelector('.dta-code'))
    const panel = await screen.findByRole('dialog')
    expect(panel).toHaveTextContent(code)
    expect(panel).toHaveTextContent('Fixed by Managed Service')
    expect(within(panel).getByRole('link', { name: 'Open in Explorer' })).toHaveAttribute('href', expect.stringMatching(/^\/explorer\/sites\/\d+$/))
    fireEvent.keyDown(document.activeElement, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})

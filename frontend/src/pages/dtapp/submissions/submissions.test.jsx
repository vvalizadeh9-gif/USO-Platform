// Submissions (UEP-83): the next batch, its letters, what is shared, the
// villages Mojri misses, and what a coordinator who only reads sees.
import { fireEvent, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as S from '../../../../e2e/submissionsFixtures.js'
import { accessibilityProblems, codes, headers, open, place, posts, press, refusal, rows, said, serve, type } from '../../../test/dtAppApi'

vi.mock('../../../api/client', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }))
vi.mock('../../../context/AuthContext', () => ({ useAuth: () => globalThis.withSeededAccess({ user: { id: 7, role: { name: 'Coordinator' } } }) }))

const api = (await import('../../../api/client')).default
const SubmissionsRoute = (await import('../../SubmissionsRoute')).default

const NO_CPM = { no_ssv: 0, counted: 0, rows: [], mismatch: [] }
const LETTER = new File(['%PDF'], 'MTN-4841.pdf', { type: 'application/pdf' })

/** The page as the owner sees it, or with the summary's fields in `who`. */
async function draw(address, { who, ...own } = {}) {
  serve(api, {
    '/submissions/summary': S.summary({ isPM: false, ...who }), '/submissions/ready': S.ready(), '/submissions/batches': S.batches(),
    '/submissions/batches/38': S.batch(38), '/submissions/batches/40': S.batch(40), '/submissions/batches/41': S.batch(41, { draft: true }), '/submissions/follow-up': S.followUp(),
    '/submissions/villages': S.yourVillages(), '/submissions/cpm-only': NO_CPM, ...own,
  })
  api.put.mockResolvedValue({ data: {} })
  api.delete.mockResolvedValue({ data: {} })
  await open(address, { '/submissions': <SubmissionsRoute />, '/submissions/batches/:number': <SubmissionsRoute /> })
}
const button = (name) => screen.getByRole('button', { name })
const tick = (name) => fireEvent.click(screen.getByRole('checkbox', { name: `Select ${name}` }))
const panel = () => within(screen.getByRole('dialog'))
const views = () => within(screen.getByRole('group', { name: 'Show' })).getAllByRole('button').map((b) => b.textContent)
/** Every late village starts ticked: keeps only these. */
const tickOnly = (...names) => {
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select all: Not in Mojri' }))
  names.forEach(tick)
}
const group = (name) => within(screen.getByRole('region', { name }))
const chooseFile = (file) => fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [file] } })
const formOf = (call) => Object.fromEntries([...call[1].entries()])

beforeEach(() => vi.resetAllMocks())

describe('To send', () => {
  it('starts with nothing ticked and makes the batch of the ticked sites', async () => {
    await draw('/submissions')
    expect(headers()).toEqual(['Site', 'Villages', 'Province', 'Reason', 'Drive-tested'])
    expect(button('Create batch 41')).toBeDisabled()
    api.post.mockResolvedValue({ data: { number: 41 } })
    tick('E3400')
    tick('E3402')
    await press('Create batch 41')
    expect(posts(api)).toEqual([['/submissions/batches', { village_ids: [1000, 1020, 1021, 1022] }]])
    expect(place()).toBe('/submissions/batches/41')
  })

  it('takes only some villages of a site, and none without an SSV report', async () => {
    const ready = S.ready()
    ready.sites = ready.sites.slice(0, 3)
    ready.sites[2].villages[1].ssv = false
    await draw('/submissions', { '/submissions/ready': ready })
    await press(/^Villages of E3402/)
    expect(screen.getByRole('checkbox', { name: 'Village 374021' })).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Village 374022' }))
    expect(screen.getByRole('checkbox', { name: 'Select E3402' })).toBePartiallyChecked()
    api.post.mockResolvedValue({ data: { number: 41 } })
    await press('Create batch 41')
    expect(posts(api)[0][1]).toEqual({ village_ids: [1022] })
  })

  it('asks the server for what is new since a day', async () => {
    await draw('/submissions')
    await press(/^New since/)
    const asked = api.get.mock.calls.filter(([path]) => path === '/submissions/ready').at(-1)[1].params
    expect(asked.since).toMatch(/^14\d\d\/\d\d\/\d\d$/)
  })

  it('lets only the PM change the owner', async () => {
    await draw('/submissions')
    expect(screen.queryByRole('button', { name: 'Change' })).toBeNull()
  })

  it('changes the owner', async () => {
    await draw('/submissions', { who: { isPM: true }, '/submissions/owner/candidates': { rows: [{ id: 7, name: 'Amir', regions: ['North'], is_owner: true }, { id: 8, name: 'Zohreh', regions: [], is_owner: false }] } })
    await press('Change')
    expect(panel().getByRole('button', { name: 'Make owner' })).toBeDisabled()
    fireEvent.click(panel().getByRole('radio', { name: /Zohreh/ }))
    await press('Make owner')
    expect(api.put).toHaveBeenCalledWith('/submissions/owner', { user_id: 8 })
    expect(said()).toContain('Zohreh is the owner of Submissions')
  })

  it('says when nothing waits', async () => {
    await draw('/submissions', { '/submissions/ready': { sites: [] } })
    expect(screen.getByText('Nothing to submit')).toBeInTheDocument()
  })
})

describe('a batch that has not gone', () => {
  it('is marked as sent without its letter, after one question', async () => {
    await draw('/submissions/batches/41')
    await press('Mark batch 41 as sent')
    expect(api.post).not.toHaveBeenCalled()
    await press(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Mark as sent' }))
    expect(posts(api)[0][0]).toBe('/submissions/batches/41/send')
    expect(posts(api)[0][1]).toBeUndefined()
    expect(said()).toContain('Batch 41 marked as sent, 64 villages')
  })

  it('gives a village back, and asks before the whole batch is cancelled', async () => {
    await draw('/submissions/batches/41')
    await press('Remove village 252000')
    expect(api.delete).toHaveBeenCalledWith('/submissions/batches/41/villages/5000')
    await press('Cancel batch')
    expect(api.post).not.toHaveBeenCalled()
    await press(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel batch' }))
    expect(posts(api)[0][0]).toBe('/submissions/batches/41/cancel')
    expect(place()).toBe('/submissions')
  })
})

describe('a sent batch', () => {
  it('shows its letters, and its villages by what Mojri says', async () => {
    await draw('/submissions/batches/40')
    const letters = within(screen.getByRole('region', { name: 'Letters' }))
    expect(letters.getByRole('button', { name: 'Open PDF, MTN to ICT HQ' })).toBeInTheDocument()
    expect(letters.getByRole('button', { name: 'Add letter, CRA HQ to CRA regions' })).toBeInTheDocument()
    expect(group('Not in Mojri').getAllByRole('listitem')).toHaveLength(21)
    expect(group('Waiting for Mojri').queryAllByRole('listitem')).toHaveLength(0)
    await press('Show the villages: Waiting for Mojri')
    expect(group('Waiting for Mojri').getAllByRole('listitem')).toHaveLength(21)
  })

  it('asks for the MTN letter first when the batch went without it', async () => {
    const early = S.batch(40)
    early.letters = { ...early.letters, mtn: { no: null, date: null, file_id: null } }
    await draw('/submissions/batches/40', { '/submissions/batches/40': early })
    await press('Add letter, MTN to ICT HQ')
    type('Letter no.', '4841/1405')
    type('Letter date', '1405/09/30')
    await press('Save')
    expect(api.post.mock.calls[0][0]).toBe('/submissions/batches/40/letters/mtn')
    expect(formOf(api.post.mock.calls[0])).toEqual({ no: '4841/1405', date: '1405/09/30' })
  })

  it('takes the PDF of a letter after the batch was sent, and keeps its number and day', async () => {
    await draw('/submissions/batches/40')
    await press('Edit letter, ICT HQ to CRA HQ and ICT provinces')
    expect(panel().getByRole('button', { name: 'Save' })).toBeDisabled()
    chooseFile(LETTER)
    await press('Save')
    const [call] = api.post.mock.calls
    expect(call[0]).toBe('/submissions/batches/40/letters/ict/file')
    expect(formOf(call).file.name).toBe('MTN-4841.pdf')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('adds a letter with its day, and says why the server refused it', async () => {
    await draw('/submissions/batches/40')
    await press('Add letter, CRA HQ to CRA regions')
    type('Letter date', '1405/09/30')
    api.post.mockRejectedValueOnce(refusal(422, 'The CRA letter is older than the ICT letter'))
    await press('Save')
    expect(panel().getByRole('alert')).toHaveTextContent('The CRA letter is older than the ICT letter')
    await press('Save')
    expect(formOf(api.post.mock.calls[1])).toEqual({ date: '1405/09/30' })
    expect(api.post.mock.calls[1][0]).toBe('/submissions/batches/40/letters/cra')
  })

  it('does not take a letter that is not a PDF or a picture', async () => {
    await draw('/submissions/batches/40')
    await press('Add letter, CRA HQ to CRA regions')
    chooseFile(new File(['x'], 'letter.docx'))
    expect(panel().getByRole('alert')).toHaveTextContent('Choose a PDF or a picture')
    chooseFile(LETTER)
    expect(panel().queryByRole('alert')).toBeNull()
  })
})

describe('Share', () => {
  const shared = async (own) => {
    await draw('/submissions/batches/40')
    api.post.mockImplementation(async (path) => ({ data: path === '/submissions/share' ? { ...S.share(), ...own } : { id: 5, token: 'tok', expires_at: '2026-12-29T09:00:00Z' } }))
  }

  it('shares the ticked villages, and says how many reports there are', async () => {
    await shared({ villages: 2, sites: 1, reports: 1 })
    tickOnly('village 252002', 'village 252005')
    await press(group('Not in Mojri').getByRole('button', { name: 'Share' }))
    expect(posts(api)[0]).toEqual(['/submissions/share', { village_ids: [5002, 5005] }])
    expect(panel().getByRole('heading', { name: 'Share 2 villages' })).toBeInTheDocument()
    expect(panel().getByText(/^ZIP, 1 of 2 reports and the Excel/)).toBeInTheDocument()
  })

  it('names the whole batch when nothing is ticked, and makes a link for seven days', async () => {
    await shared()
    await press(screen.getAllByRole('button', { name: 'Share' })[0])
    expect(posts(api)[0][1].batch).toBe(40)
    expect(panel().getByText(/^ZIP, 61 of 64 reports/)).toBeInTheDocument()
    await press('Make a 7-day link')
    expect(posts(api)[1][0]).toBe('/submissions/share/link')
    expect(panel().getByRole('status')).toHaveTextContent('The link is ready')
  })

  it('copies the link, and turns it off', async () => {
    const writeText = vi.fn().mockResolvedValue()
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }))
    await shared({ link: { id: 5, token: 'tok', expires_at: '2026-12-29T09:00:00Z' } })
    await press(screen.getAllByRole('button', { name: 'Share' })[0])
    await press('Copy')
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/\/submissions\/packages\/tok\?part=1$/))
    await press('Copy message')
    expect(writeText.mock.calls.at(-1)[0]).toContain('SSV files of 64 villages on 41 sites')
    await press('Turn off')
    expect(api.delete).toHaveBeenCalledWith('/submissions/share/link/5')
    vi.unstubAllGlobals()
  })

  it('offers no link when no village has a report', async () => {
    await shared({ reports: 0 })
    await press(screen.getAllByRole('button', { name: 'Share' })[0])
    expect(panel().queryByRole('button', { name: 'Make a 7-day link' })).toBeNull()
    expect(panel().getByRole('button', { name: 'Copy message' })).toBeDisabled()
  })
})

describe('villages Mojri misses', () => {
  it('are told to ICT from their batch, with a note', async () => {
    await draw('/submissions/batches/40')
    tickOnly('village 252002')
    await press('I told ICT')
    type(/^Note for ICT/, ' asked by phone ')
    await press('Save for 1 village')
    expect(posts(api)).toEqual([['/submissions/follow-up/raise', { item_ids: [40002], note: 'asked by phone' }]])
  })

  it('are sent again', async () => {
    await draw('/submissions/batches/40')
    tickOnly('village 252002', 'village 252005')
    await press('Send again')
    expect(posts(api)[0]).toEqual(['/submissions/follow-up/resend', { item_ids: [40002, 40005] }])
  })

  it('narrow the batches to those with some, also from the old address', async () => {
    await draw('/submissions?view=follow-up')
    expect(within(screen.getByRole('listbox', { name: 'Batches' })).getAllByRole('option')).toHaveLength(1)
  })

  it('have a place of their own when they went to ICT before UEP', async () => {
    await draw('/submissions?view=batches', { '/submissions/follow-up': S.followUpOutside() })
    fireEvent.click(screen.getByRole('option', { name: /^Sent outside UEP/ }))
    await press('Send again')
    expect(posts(api)[0]).toEqual(['/submissions/follow-up/resend', { item_ids: [900] }])
  })
})

describe('villages that cannot be sent', () => {
  it('are behind their number in To send, and can go after all when Mojri counted them', async () => {
    await draw('/submissions', { '/submissions/cpm-only': S.cpmOnly() })
    expect(views()).toEqual(['To send', 'Batches'])
    await press(/20 cannot be sent/)
    expect(rows()).toHaveLength(20)
    await press('Send village 81012 to ICT after all')
    expect(posts(api)[0]).toEqual(['/submissions/counted/clear', { village_ids: [6012] }])
  })
})

describe('who only reads', () => {
  const reader = { scoped: true, canAct: false }

  it('sees where the villages of their regions stand, what needs somebody first', async () => {
    await draw('/submissions', { who: reader })
    expect(views()).toEqual(['Your villages', 'Batches'])
    expect(within(rows()[0]).getByText('Follow up')).toBeInTheDocument()
    expect(codes()).toHaveLength(60)
  })

  it('can open a batch and take its data, and change nothing', async () => {
    await draw('/submissions/batches/40', { who: reader })
    expect(screen.queryByRole('button', { name: /^(Add|Edit) letter/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Import past batches' })).toBeNull()
    api.post.mockResolvedValue({ data: S.share() })
    await press(screen.getAllByRole('button', { name: 'Share' })[0])
    expect(panel().getByRole('button', { name: 'Download the village data' })).toBeEnabled()
    expect(panel().queryByRole('button', { name: 'Copy message' })).toBeNull()
    expect(panel().queryByText(/ZIP/)).toBeNull()
  })
})

describe('every view', () => {
  it('says when the Mojri file is old', async () => {
    const summary = S.summary({ isPM: true })
    summary.mojri.stale = true
    await draw('/submissions', { '/submissions/summary': summary })
    expect(screen.getByText(/^The Mojri file is from/)).toBeInTheDocument()
  })

  it.each(['/submissions', '/submissions/batches/40', '/submissions/batches/41', '/submissions?view=follow-up'])('%s has no accessibility problems', async (address) => {
    await draw(address)
    expect(await accessibilityProblems()).toBe('')
  }, 20000)

  it('has a panel without accessibility problems', async () => {
    await draw('/submissions/batches/40')
    await press('Add letter, CRA HQ to CRA regions')
    expect(await accessibilityProblems()).toBe('')
  }, 20000)
})

// Submissions (UEP-83): the next batch, its letters, what is shared, the
// follow up, and what a coordinator who only reads sees.
import { fireEvent, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as S from '../../../../e2e/submissionsFixtures.js'
import { accessibilityProblems, codes, headers, list, open, place, posts, press, refusal, rows, said, serve, type } from '../../../test/dtAppApi'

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
    '/submissions/batches/40': S.batch(40), '/submissions/batches/41': S.batch(41, { draft: true }), '/submissions/follow-up': S.followUp(),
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
const chooseFile = (file) => fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [file] } })
const formOf = (call) => Object.fromEntries([...call[1].entries()])

beforeEach(() => vi.resetAllMocks())

describe('Ready', () => {
  it('starts with nothing ticked and makes the draft of the ticked sites', async () => {
    await draw('/submissions')
    expect(headers()).toEqual(['Site', 'Villages', 'Province', 'Reason', 'Drive-tested'])
    expect(button('Create draft #41')).toBeDisabled()
    api.post.mockResolvedValue({ data: { number: 41 } })
    tick('E3400')
    tick('E3402')
    await press('Create draft #41')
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
    await press('Create draft #41')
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

  it('says when the next batch is due if nothing waits', async () => {
    await draw('/submissions', { '/submissions/ready': { sites: [] } })
    expect(screen.getByText('The next batch is due in 3 days.')).toBeInTheDocument()
  })
})

describe('a draft', () => {
  it('is sent with the number and the day of the MTN letter; the PDF can come later', async () => {
    await draw('/submissions/batches/41')
    expect(button('Mark as sent')).toBeDisabled()
    type('Letter no.', '4841/1405')
    type('Letter date', '1405/09/30')
    await press('Mark as sent')
    const [path, body] = api.post.mock.calls[0]
    expect(path).toBe('/submissions/batches/41/send')
    expect(Object.fromEntries(body.entries())).toEqual({ mtn_letter_no: '4841/1405', mtn_letter_date: '1405/09/30' })
  })

  it('does not take a letter that is not a PDF or a picture', async () => {
    await draw('/submissions/batches/41')
    chooseFile(new File(['x'], 'letter.docx'))
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a PDF or a picture')
    chooseFile(LETTER)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText('MTN-4841.pdf')).toBeInTheDocument()
  })

  it('gives a village back, and asks before the whole draft is cancelled', async () => {
    await draw('/submissions/batches/41')
    await press('Remove village 252000')
    expect(api.delete).toHaveBeenCalledWith('/submissions/batches/41/villages/5000')
    await press('Cancel draft')
    expect(api.post).not.toHaveBeenCalled()
    await press(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel draft' }))
    expect(posts(api)[0][0]).toBe('/submissions/batches/41/cancel')
    expect(place()).toBe('/submissions')
  })
})

describe('a sent batch', () => {
  it('shows its letters and what Mojri says of every village', async () => {
    await draw('/submissions/batches/40')
    expect(headers()).toEqual(['Site', 'Village ID', 'Village', 'Province', 'Mojri'])
    expect(button('Letter PDF, MTN to ICT HQ')).toBeInTheDocument()
    expect(button('Add PDF, ICT HQ to provinces and CRA')).toBeInTheDocument()
    expect(button('Add letter, CRA HQ to regions')).toBeInTheDocument()
  })

  it('takes the PDF of a letter after the batch was sent, and keeps its number and day', async () => {
    await draw('/submissions/batches/40')
    await press('Add PDF, ICT HQ to provinces and CRA')
    expect(panel().getByRole('button', { name: 'Save' })).toBeDisabled()
    chooseFile(LETTER)
    await press('Save')
    const [call] = api.post.mock.calls
    expect(call[0]).toBe('/submissions/batches/40/letters/ict/file')
    expect(formOf(call).file.name).toBe('MTN-4841.pdf')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(said()).toContain('ICT HQ to provinces and CRA: PDF saved')
  })

  it('changes only the PDF of the MTN letter', async () => {
    await draw('/submissions/batches/40')
    await press('Letter PDF, MTN to ICT HQ')
    expect(panel().queryByRole('textbox')).toBeNull()
    expect(panel().getByRole('button', { name: 'Open PDF' })).toBeInTheDocument()
    chooseFile(LETTER)
    await press('Save')
    expect(posts(api)[0][0]).toBe('/submissions/batches/40/letters/mtn/file')
  })

  it('adds a letter with its day, and says why the server refused it', async () => {
    await draw('/submissions/batches/40')
    await press('Add letter, CRA HQ to regions')
    type('Letter date', '1405/09/30')
    api.post.mockRejectedValueOnce(refusal(422, 'The CRA letter is older than the ICT letter'))
    await press('Save')
    expect(panel().getByRole('alert')).toHaveTextContent('The CRA letter is older than the ICT letter')
    await press('Save')
    expect(formOf(api.post.mock.calls[1])).toEqual({ date: '1405/09/30' })
    expect(api.post.mock.calls[1][0]).toBe('/submissions/batches/40/letters/cra')
  })
})

describe('Share', () => {
  const shared = async (own) => {
    await draw('/submissions/batches/40')
    api.post.mockImplementation(async (path) => ({ data: path === '/submissions/share' ? { ...S.share(), ...own } : { id: 5, token: 'tok', expires_at: '2026-12-29T09:00:00Z' } }))
  }

  it('shares the ticked villages, and says how many reports there are', async () => {
    await shared({ villages: 2, sites: 1, reports: 1 })
    tick('village 252000')
    tick('village 252001')
    await press('Share 2 villages')
    expect(posts(api)[0]).toEqual(['/submissions/share', { village_ids: [5000, 5001] }])
    expect(panel().getByRole('heading', { name: 'Share 2 villages' })).toBeInTheDocument()
    expect(panel().getByText(/^ZIP, 1 of 2 reports and the Excel/)).toBeInTheDocument()
  })

  it('names the whole batch when nothing is ticked, and makes a link for seven days', async () => {
    await shared()
    await press('Share 64 villages')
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
    await press('Share 64 villages')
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
    await press('Share 64 villages')
    expect(panel().queryByRole('button', { name: 'Make a 7-day link' })).toBeNull()
    expect(panel().getByRole('button', { name: 'Copy message' })).toBeDisabled()
  })
})

describe('Follow up', () => {
  it('marks villages as raised with ICT, with a note', async () => {
    await draw('/submissions?view=follow-up')
    tick('village 93800')
    type(/^Note for ICT/, ' asked by phone ')
    await press('Mark raised')
    expect(posts(api)).toEqual([['/submissions/follow-up/raise', { item_ids: [900], note: 'asked by phone' }]])
    expect(said()).toContain('1 village marked as raised with ICT')
  })

  it('sends villages again', async () => {
    await draw('/submissions?view=follow-up')
    tick('village 93800')
    tick('village 93801')
    await press('Send again')
    expect(posts(api)[0]).toEqual(['/submissions/follow-up/resend', { item_ids: [900, 901] }])
  })
})

describe('villages without an SSV report', () => {
  it('have a view of their own only when there are some', async () => {
    await draw('/submissions')
    expect(views()).toEqual(['Ready', 'Batches', 'Follow up 9'])
  })

  it('can be sent after all when Mojri counted them', async () => {
    await draw('/submissions?view=no-ssv', { '/submissions/cpm-only': S.cpmOnly() })
    expect(views()).toEqual(['Ready', 'Batches', 'Follow up 9', 'No SSV'])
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
    expect(screen.queryByRole('button', { name: /^Add (letter|PDF)/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Import past batches' })).toBeNull()
    api.post.mockResolvedValue({ data: S.share() })
    await press('Share 64 villages')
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
    expect(list()).toBeInTheDocument()
    expect(await accessibilityProblems()).toBe('')
  }, 20000)

  it('has a panel without accessibility problems', async () => {
    await draw('/submissions/batches/40')
    await press('Add letter, CRA HQ to regions')
    expect(await accessibilityProblems()).toBe('')
  }, 20000)
})

// Acceptance › ICT / CRA filing (UEP-32 §2): the status card, the village
// list, the filling panel (per-tech results, one category per rejected
// village, the letter row only after a change), and Fill by letter (§3).
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }))
vi.mock('../../context/ToastContext', () => ({ useToast: () => toast }))
vi.mock('../../shell/HomeData', () => ({ useHomeData: () => ({ data: null, reload: vi.fn() }) }))
vi.mock('../../shell/crumbs', () => ({ usePageCrumb: () => {} }))
const api = vi.hoisted(() => ({
  fetchVillages: vi.fn(), fetchCategories: vi.fn(), saveUpdate: vi.fn(), uploadScan: vi.fn(),
}))
vi.mock('./api', () => api)

const FilingPage = (await import('./FilingPage')).default
const FillByLetterPage = (await import('./FillByLetterPage')).default

const tech = (t, state = 'waiting') => ({ tech: t, state })
const row = (id, bucket, extra = {}) => ({
  case_id: id, village_id: id, village_code: `V-${id}`, village_name: `روستا ${id}`, site_code: `ESF-${id}`,
  work_item_id: id, province: 'اصفهان', contractor: 'Contractor A', contractor_id: 1,
  state: bucket.startsWith('rejected') ? 'rejected' : 'waiting', category: bucket.startsWith('rejected') ? 'NWG RND' : null,
  basket_owner: 'Contractor A', status_bucket: bucket, days_in_basket: 20 - id, over_sla: id === 1,
  stale: bucket === 'not_filled', in_validation: bucket === 'in_validation', read_only: false,
  techs: [tech('2G'), tech('3G'), tech('4G')], last_comment: { text: 'Asked ICT', by: 'PM', age_days: 2 }, ...extra,
})

const STAFF = { record_letters: true, comment: true, change_basket: true, lands_directly: true, read_only: false }
const CONTRACTOR = { record_letters: true, comment: true, change_basket: false, lands_directly: false, read_only: false }

function payload(rows, can = STAFF) {
  const buckets = { not_filled: 0, rejected: 0, waiting: 0, rejected_teams: 0, in_validation: 0 }
  rows.forEach((r) => { buckets[r.status_bucket] += 1 })
  return { authority: 'ICT', view: 'villages', counts: {}, can, buckets, rows, contractors: [{ id: 1, name: 'Contractor A' }] }
}

const ROWS = [row(1, 'not_filled'), row(2, 'rejected'), row(3, 'waiting'), row(4, 'in_validation', { techs: [tech('2G', 'in_validation')] })]
const CATS = [
  { id: 1, code: 'nwg_rnd', label: 'NWG RND', basket_role: 'NwgPlanning' },
  { id: 2, code: 'contractor', label: 'Contractor', basket_role: 'Contractor' },
]

const renderPage = (path = '/filing/ict') => render(
  <MemoryRouter initialEntries={[path]}><FilingPage authority="ICT" /></MemoryRouter>,
)
const panel = () => screen.getByRole('region', { name: 'Filling panel' })

beforeEach(() => {
  vi.clearAllMocks()
  api.fetchVillages.mockResolvedValue(payload(ROWS))
  api.fetchCategories.mockResolvedValue(CATS)
  api.saveUpdate.mockResolvedValue({ applied: [1], in_validation: [] })
  api.uploadScan.mockResolvedValue({ scan_id: 'scan-1', filename: 'letter.pdf' })
})

describe('ICT filing', () => {
  it('has no ICT | CRA switch, and a Fill by letter button', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: 'ICT filing' })).toBeInTheDocument()
    expect(screen.queryByRole('radiogroup', { name: 'Authority' })).toBeNull()
    expect(screen.getByRole('link', { name: /Fill by letter/ })).toHaveAttribute('href', '/filing/ict/letter')
  })

  it('counts the buckets, hides empty chips, and filters with a click that a second click clears', async () => {
    const user = userEvent.setup()
    renderPage()
    const status = await screen.findByRole('region', { name: 'Status' })
    expect(within(status).getByText('villages not approved').previousSibling).toHaveTextContent('4')
    expect(within(status).queryByRole('button', { name: /Rejected · teams/ })).toBeNull()
    const rejected = within(status).getByRole('button', { name: /^Rejected/ })
    await user.click(rejected)
    expect(rejected).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByRole('row')).toHaveLength(2)
    await user.click(rejected)
    expect(screen.getAllByRole('row')).toHaveLength(5)
  })

  it('lists villages with Site · province and one chip per requested technology', async () => {
    renderPage()
    expect(await screen.findByRole('columnheader', { name: 'Site · province' })).toBeInTheDocument()
    const first = screen.getAllByRole('row')[1]
    expect(within(first).getByText('روستا 1')).toBeInTheDocument()
    expect(within(first).getByText('ESF-1')).toBeInTheDocument()
    expect(within(first).getAllByText(/^[234]G$/)).toHaveLength(3)
  })

  it('shows the contractor group captions to a contractor', async () => {
    api.fetchVillages.mockResolvedValue(payload([...ROWS, row(5, 'rejected_teams', { read_only: true })], CONTRACTOR))
    renderPage()
    expect(await screen.findByText('Your action')).toBeInTheDocument()
    expect(screen.getByText('With others')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Rejected · teams/ })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Contractor' })).toBeNull()
  })

  it('lets a contractor act on a village that is with another team (UEP-36)', async () => {
    const teams = row(5, 'rejected_teams', { with_others: true, basket_owner: 'CPG Power', techs: [tech('2G', 'approved'), tech('4G', 'rejected')] })
    api.fetchVillages.mockResolvedValue(payload([teams], CONTRACTOR))
    renderPage()
    await screen.findByRole('heading', { name: 'روستا 5' })
    expect(within(panel()).getByText(/With CPG Power\. Your letter goes to validation/)).toBeInTheDocument()
    expect(within(panel()).getByText('Letter number')).toBeInTheDocument()
    expect(within(panel()).getByRole('button', { name: /Save/ })).toBeEnabled()
  })

  it('shows who returned a village, why, and starts from what the contractor filed (UEP-36)', async () => {
    const back = { by: 'Sara', role: 'PM', at: '2026-12-02T08:00:00', reason: 'Scan is unreadable', round: 1,
      techs: { '2G': 'approved', '3G': 'approved', '4G': 'rejected' }, category: 'contractor',
      letter_no: '9941', letter_date: '2026-11-20', comment: 'Rejected 4G' }
    api.fetchVillages.mockResolvedValue(payload([row(1, 'waiting', { returned: back })], CONTRACTOR))
    renderPage()
    await screen.findByRole('heading', { name: 'روستا 1' })
    expect(within(panel()).getByText(/Returned by the PM/)).toBeInTheDocument()
    expect(within(panel()).getByText('Scan is unreadable')).toBeInTheDocument()
    expect(within(panel()).getByRole('textbox', { name: /Letter number/ })).toHaveValue('۹۹۴۱')
    expect(within(panel()).getByRole('textbox', { name: /Comment/ })).toHaveValue('Rejected 4G')
  })

  it('opens the first village with only its requested technologies', async () => {
    api.fetchVillages.mockResolvedValue(payload([row(1, 'not_filled', { techs: [tech('2G'), tech('4G')] })]))
    renderPage()
    await screen.findByRole('heading', { name: 'روستا 1' })
    expect(within(panel()).getByRole('group', { name: '2G result' })).toBeInTheDocument()
    expect(within(panel()).queryByRole('group', { name: '3G result' })).toBeNull()
  })

  it('saves a comment when no technology is set; the letter fields stay visible', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('heading', { name: 'روستا 1' })
    expect(within(panel()).getByText('Letter number')).toBeInTheDocument()
    await user.type(within(panel()).getByRole('textbox', { name: /Comment/ }), 'Chased ICT')
    await user.click(within(panel()).getByRole('button', { name: /Save comment/ }))
    expect(api.saveUpdate).toHaveBeenCalledWith(expect.objectContaining({ choice: 'comment', village_ids: [1], comment: 'Chased ICT' }))
  })

  it('rejects the village on one rejected tech and blocks Save until a category is picked', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('heading', { name: 'روستا 1' })
    const p = panel()
    await user.click(within(p).getByRole('button', { name: 'All approved' }))
    await user.click(within(within(p).getByRole('group', { name: '4G result' })).getByRole('button', { name: /Rejected/ }))
    expect(within(p).getByText('Letter number')).toBeInTheDocument()
    expect(within(p).getByText(/Village rejected · category/)).toBeInTheDocument()
    await user.click(within(p).getByRole('button', { name: /Submit and next/ }))
    expect(within(p).getByText('Pick a category.')).toBeInTheDocument()
    expect(api.saveUpdate).not.toHaveBeenCalled()
    await user.click(within(p).getByRole('radio', { name: 'NWG RND' }))
    expect(within(p).getByText('→ NWG RND basket')).toBeInTheDocument()
    expect(within(p).queryByText('Pick a category.')).toBeNull()
    expect(within(p).getByText('Fix 3 things to save')).toBeInTheDocument()
  })

  it('sends one item with per-tech results and the category', async () => {
    const user = userEvent.setup()
    const { container } = renderPage()
    await screen.findByRole('heading', { name: 'روستا 1' })
    const p = panel()
    await user.click(within(p).getByRole('button', { name: 'All approved' }))
    await user.click(within(within(p).getByRole('group', { name: '3G result' })).getByRole('button', { name: /Rejected/ }))
    await user.click(within(p).getByRole('radio', { name: 'NWG RND' }))
    await user.type(within(p).getByRole('textbox', { name: /Letter number/ }), '9870')
    await user.type(within(p).getByRole('textbox', { name: /Letter date/ }), '20 Nov 2026')
    const fileInput = container.querySelector('input[type=file][accept^=".pdf"]')
    await user.upload(fileInput, new File(['%PDF'], 'letter.pdf', { type: 'application/pdf' }))
    expect(await within(p).findByText('4 B')).toBeInTheDocument()
    await user.type(within(p).getByRole('textbox', { name: /Comment/ }), 'Letter received')
    await user.click(within(p).getByRole('button', { name: /Submit and next/ }))
    await waitFor(() => expect(api.saveUpdate).toHaveBeenCalled())
    expect(api.saveUpdate.mock.calls[0][0]).toMatchObject({
      authority: 'ICT', letter_no: '9870', letter_date: '2026-11-20', scan_ids: ['scan-1'],
      items: [{ village_id: 1, techs: { '2G': 'approved', '3G': 'rejected', '4G': 'approved' }, category: 'nwg_rnd' }],
    })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('روستا 1 · ICT submitted'))
  })

  it('locks a village that is in validation', async () => {
    renderPage('/filing/ict?village=4')
    await screen.findByRole('heading', { name: 'روستا 4' })
    const quiet = within(panel()).getByText('Sent to ICT validation. Nothing to fill until it is checked.').parentElement
    expect(within(quiet).getByRole('button', { name: 'Next village' })).toBeInTheDocument()
    expect(within(panel()).queryByRole('textbox')).toBeNull()
  })

  it('starts the letter empty, explains every missing field and saves with no files', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('heading', { name: 'روستا 1' })
    const p = panel()
    await user.click(within(p).getByRole('button', { name: 'All approved' }))
    expect(within(p).getByRole('textbox', { name: /Letter number/ })).toHaveValue('')
    expect(within(p).getByRole('textbox', { name: /Letter date/ })).toHaveValue('')
    expect(within(p).queryByText(/\*/, { selector: '.fd *' })).toBeNull()
    await user.click(within(p).getByRole('button', { name: /Submit and next/ }))
    expect(within(p).getByText('Enter the letter number.')).toBeInTheDocument()
    expect(within(p).getAllByText('Pick the letter date.').length).toBeGreaterThan(0)
    expect(within(p).getByText('Add a comment.')).toBeInTheDocument()
    expect(within(p).getByText('Fix 3 things to save')).toBeInTheDocument()
    expect(api.saveUpdate).not.toHaveBeenCalled()
    await user.type(within(p).getByRole('textbox', { name: /Letter number/ }), '##')
    await user.type(within(p).getByRole('textbox', { name: /Letter date/ }), 'tomorrow')
    expect(within(p).getByText('Use only letters, digits, spaces, “/”, “-” or “.”.')).toBeInTheDocument()
    expect(within(p).getAllByText('Use a date like 28 Nov 2026, or pick one.').length).toBeGreaterThan(0)
    await user.clear(within(p).getByRole('textbox', { name: /Letter number/ }))
    await user.type(within(p).getByRole('textbox', { name: /Letter number/ }), '9870/ص')
    await user.clear(within(p).getByRole('textbox', { name: /Letter date/ }))
    await user.type(within(p).getByRole('textbox', { name: /Letter date/ }), '2026-11-20')
    await user.type(within(p).getByRole('textbox', { name: /Comment/ }), 'ok')
    await user.click(within(p).getByRole('button', { name: /Submit and next/ }))
    await waitFor(() => expect(api.saveUpdate).toHaveBeenCalled())
    expect(api.saveUpdate.mock.calls[0][0]).toMatchObject({ letter_no: '9870/ص', letter_date: '2026-11-20', scan_ids: [] })
  })

  it('asks before saving a partial result, then sends only the techs that were set', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('heading', { name: 'روستا 1' })
    const p = panel()
    await user.click(within(within(p).getByRole('group', { name: '2G result' })).getByRole('button', { name: /Approved/ }))
    expect(within(p).getByText('2G approved · 3G, 4G waiting')).toBeInTheDocument()
    await user.type(within(p).getByRole('textbox', { name: /Letter number/ }), '9870')
    await user.type(within(p).getByRole('textbox', { name: /Letter date/ }), '2026-11-20')
    await user.type(within(p).getByRole('textbox', { name: /Comment/ }), '2G only')
    await user.click(within(p).getByRole('button', { name: /Submit and next/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Submit a partial result?' })
    expect(within(dialog).getByText('Only 2G has a result. 3G, 4G will stay waiting for ICT.')).toBeInTheDocument()
    expect(api.saveUpdate).not.toHaveBeenCalled()
    await user.click(within(dialog).getByRole('button', { name: 'Submit 2G only' }))
    await waitFor(() => expect(api.saveUpdate).toHaveBeenCalled())
    expect(api.saveUpdate.mock.calls[0][0].items[0].techs).toEqual({ '2G': 'approved' })
  })

  it('refuses a wrong or too-big file on its own card, before any upload, and can remove it', async () => {
    const user = userEvent.setup({ applyAccept: false })
    const { container } = renderPage()
    await screen.findByRole('heading', { name: 'روستا 1' })
    const p = panel()
    await user.click(within(p).getByRole('button', { name: 'All approved' }))
    const scanInput = container.querySelector('input[type=file][accept^=".pdf"]')
    const attachInput = container.querySelector('input[type=file][accept^=".xls"]')
    expect(attachInput.accept).toBe('.xls,.xlsx,.csv,.zip')
    expect(scanInput.multiple).toBe(true)
    await user.upload(scanInput, new File(['x'], 'notes.docx'))
    expect(within(p).getByText('notes.docx')).toBeInTheDocument()
    expect(within(p).getByText('Not accepted here. Use PDF, JPG, PNG, WEBP, HEIC or TIFF.')).toBeInTheDocument()
    const big = new File(['x'], 'villages.zip')
    Object.defineProperty(big, 'size', { value: 25 * 1024 * 1024 })
    await user.upload(attachInput, big)
    expect(within(p).getByText('25.0 MB is too big. The limit is 20 MB.')).toBeInTheDocument()
    expect(api.uploadScan).not.toHaveBeenCalled()
    await user.click(within(p).getByRole('button', { name: 'Remove notes.docx' }))
    expect(within(p).queryByText(/notes\.docx/)).toBeNull()
    await user.upload(attachInput, [new File(['a,b'], 'a.csv'), new File(['PK'], 'b.xlsx')])
    expect(api.uploadScan).toHaveBeenCalledTimes(2)
  })

  it('asks before leaving a village with unsaved work', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('heading', { name: 'روستا 1' })
    await user.type(within(panel()).getByRole('textbox', { name: /Comment/ }), 'half typed')
    await user.click(screen.getByRole('button', { name: /روستا 2/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Leave this village?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('heading', { name: 'روستا 1' })).toBeInTheDocument()
    expect(within(panel()).getByRole('textbox', { name: /Comment/ })).toHaveValue('half typed')
    await user.click(screen.getByRole('button', { name: /روستا 2/ }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Leave this village?' })).getByRole('button', { name: 'Discard and leave' }))
    expect(await screen.findByRole('heading', { name: 'روستا 2' })).toBeInTheDocument()
  })

  it('moves the selection with the arrow keys', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('heading', { name: 'روستا 1' })
    await user.keyboard('{ArrowDown}')
    expect(await screen.findByRole('heading', { name: 'روستا 2' })).toBeInTheDocument()
  })

  // UEP-40 E: Home's "Returned" row lands on the returned villages only.
  const back = { by: 'Sara', role: 'PM', at: '2026-12-02T08:00:00', reason: 'Wrong attachment', round: 1, techs: {} }

  it('shows only the returned villages from a bucket=returned link', async () => {
    api.fetchVillages.mockResolvedValue(payload([row(1, 'waiting'), row(2, 'waiting', { returned: back }), row(3, 'rejected')], CONTRACTOR))
    renderPage('/filing/ict?bucket=returned')
    expect(await screen.findByRole('heading', { name: 'روستا 2' })).toBeInTheDocument()
    expect(screen.getAllByRole('row')).toHaveLength(2)
  })

  it('goes on to CRA when ICT has nothing returned', async () => {
    api.fetchVillages.mockResolvedValue(payload([row(1, 'waiting')], CONTRACTOR))
    render(
      <MemoryRouter initialEntries={['/filing/ict?bucket=returned']}>
        <Routes>
          <Route path="/filing/ict" element={<FilingPage authority="ICT" />} />
          <Route path="/filing/cra" element={<p>CRA filing page</p>} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByText('CRA filing page')).toBeInTheDocument()
  })
})

describe('Fill by letter', () => {
  const renderLetter = () => render(<MemoryRouter><FillByLetterPage authority="ICT" /></MemoryRouter>)
  const codes = () => screen.getByRole('textbox', { name: 'Village codes and site IDs' })

  it('adds a site\'s pending villages, defaults every tech to approved, and flags unknown codes', async () => {
    const user = userEvent.setup()
    api.fetchVillages.mockResolvedValue(payload([row(1, 'waiting', { site_code: 'ESF-118' }), row(2, 'waiting', { site_code: 'ESF-118' }), row(4, 'in_validation', { site_code: 'ESF-118' })]))
    renderLetter()
    await waitFor(() => expect(api.fetchVillages).toHaveBeenCalled())
    await user.type(codes(), 'ESF-118 V-XXX-1 ')
    expect(screen.getByText('V-XXX-1 not found')).toBeInTheDocument()
    expect(screen.getByText('2 villages')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /approved$/, pressed: true })).toHaveLength(6)
    await user.click(screen.getByRole('button', { name: /Submit 2 villages/ }))
    expect(screen.getByText('Fix 3 things to save')).toBeInTheDocument()
    expect(api.saveUpdate).not.toHaveBeenCalled()
  })

  it('makes a village rejected on any ✗ and requires its category', async () => {
    const user = userEvent.setup()
    renderLetter()
    await waitFor(() => expect(api.fetchVillages).toHaveBeenCalled())
    await user.type(codes(), 'V-3 ')
    await user.click(screen.getByRole('button', { name: 'V-3 4G rejected' }))
    expect(screen.getByText('1 need a category')).toBeInTheDocument()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Category for V-3' }), 'nwg_rnd')
    expect(screen.queryByText('1 need a category')).toBeNull()
  })

  it('saves with the files optional, one item per village', async () => {
    const user = userEvent.setup()
    api.saveUpdate.mockResolvedValue({ applied: [3], in_validation: [] })
    const { container } = renderLetter()
    await waitFor(() => expect(api.fetchVillages).toHaveBeenCalled())
    await user.type(screen.getByRole('textbox', { name: /Letter number/ }), '9941')
    await user.type(screen.getByRole('textbox', { name: /Letter date/ }), '20 Nov 2026')
    await user.upload(container.querySelector('input[accept^=".pdf"]'), new File(['%PDF'], 'letter.pdf'))
    expect(await screen.findByText('4 B')).toBeInTheDocument()
    await user.type(codes(), 'V-3 ')
    await user.type(screen.getByRole('textbox', { name: /Comment/ }), 'Letter received')
    await user.click(screen.getByRole('button', { name: /Submit 1 villages/ }))
    await waitFor(() => expect(api.saveUpdate).toHaveBeenCalled())
    expect(api.saveUpdate.mock.calls[0][0]).toMatchObject({
      scan_ids: ['scan-1'], items: [{ village_id: 3, techs: { '2G': 'approved', '3G': 'approved', '4G': 'approved' }, category: null }],
    })
    expect(await screen.findByText(/submitted · 1 villages updated/)).toBeInTheDocument()
  })
})

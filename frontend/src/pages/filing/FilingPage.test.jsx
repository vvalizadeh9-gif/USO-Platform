// Acceptance › ICT / CRA filing (UEP-32 §2): the status card, the village
// list, the filling panel (per-tech results, one category per rejected
// village, the letter row only after a change), and Fill by letter (§3).
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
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

  it('opens the first village with only its requested technologies', async () => {
    api.fetchVillages.mockResolvedValue(payload([row(1, 'not_filled', { techs: [tech('2G'), tech('4G')] })]))
    renderPage()
    await screen.findByRole('heading', { name: 'روستا 1' })
    expect(within(panel()).getByRole('group', { name: '2G result' })).toBeInTheDocument()
    expect(within(panel()).queryByRole('group', { name: '3G result' })).toBeNull()
  })

  it('saves a comment when no technology is set, without the letter row', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('heading', { name: 'روستا 1' })
    expect(within(panel()).queryByText('Letter number')).toBeNull()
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
    expect(within(p).getByRole('button', { name: 'Pick a category' })).toBeDisabled()
    await user.click(within(p).getByRole('radio', { name: 'NWG RND' }))
    expect(within(p).getByText('Village rejected · to NWG RND')).toBeInTheDocument()
    expect(within(p).getByText('→ NWG RND basket')).toBeInTheDocument()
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
    await user.type(within(p).getByRole('textbox', { name: /Date/ }), '1405/09/07')
    const fileInput = container.querySelector('input[type=file][accept=".pdf"]')
    await user.upload(fileInput, new File(['%PDF'], 'letter.pdf', { type: 'application/pdf' }))
    await user.type(within(p).getByRole('textbox', { name: /Comment/ }), 'Letter received')
    await user.click(within(p).getByRole('button', { name: /Save and next/ }))
    await waitFor(() => expect(api.saveUpdate).toHaveBeenCalled())
    expect(api.saveUpdate.mock.calls[0][0]).toMatchObject({
      authority: 'ICT', letter_no: '9870', scan_ids: ['scan-1'],
      items: [{ village_id: 1, techs: { '2G': 'approved', '3G': 'rejected', '4G': 'approved' }, category: 'nwg_rnd' }],
    })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('روستا 1 · ICT saved'))
  })

  it('locks a village that is in validation', async () => {
    renderPage('/filing/ict?village=4')
    await screen.findByRole('heading', { name: 'روستا 4' })
    const quiet = within(panel()).getByText('Sent to ICT validation. Nothing to fill until it is checked.').parentElement
    expect(within(quiet).getByRole('button', { name: 'Next village' })).toBeInTheDocument()
    expect(within(panel()).queryByRole('textbox')).toBeNull()
  })

  it('moves the selection with the arrow keys', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('heading', { name: 'روستا 1' })
    await user.keyboard('{ArrowDown}')
    expect(await screen.findByRole('heading', { name: 'روستا 2' })).toBeInTheDocument()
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
    expect(screen.getByRole('button', { name: /Save 2 villages/ })).toBeDisabled()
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

  it('saves with the Excel optional, one item per village', async () => {
    const user = userEvent.setup()
    api.saveUpdate.mockResolvedValue({ applied: [3], in_validation: [] })
    const { container } = renderLetter()
    await waitFor(() => expect(api.fetchVillages).toHaveBeenCalled())
    await user.type(screen.getByRole('textbox', { name: /Number/ }), '9941')
    await user.type(screen.getByRole('textbox', { name: /Date/ }), '1405/09/07')
    await user.upload(container.querySelector('input[accept=".pdf"]'), new File(['%PDF'], 'letter.pdf'))
    await user.type(codes(), 'V-3 ')
    await user.type(screen.getByRole('textbox', { name: /Comment/ }), 'Letter received')
    await user.click(screen.getByRole('button', { name: /Save 1 villages/ }))
    await waitFor(() => expect(api.saveUpdate).toHaveBeenCalled())
    expect(api.saveUpdate.mock.calls[0][0]).toMatchObject({
      scan_ids: ['scan-1'], items: [{ village_id: 3, techs: { '2G': 'approved', '3G': 'approved', '4G': 'approved' }, category: null }],
    })
    expect(await screen.findByText(/saved · 1 villages updated/)).toBeInTheDocument()
  })
})

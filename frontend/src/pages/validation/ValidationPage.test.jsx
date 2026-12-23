// ICT / CRA validation (UEP-32 §4): one village inbox grouped by letter; a
// letter's checkbox selects its villages; single and batch Confirm / Return
// with Undo; the Return reason is required; a changed category is sent; the
// letter on the right, its Excel tab only with an xlsx, full screen and Esc.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { groupByLetter, letterState, matchRow, reviewBody, toggleLetter } from './villageModel'

const auth = vi.hoisted(() => ({ role: 'Coordinator' }))
vi.mock('../../context/AuthContext', () => ({ useAuth: () => globalThis.withSeededAccess({ user: { id: 7, role: { name: auth.role } } }) }))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }))
vi.mock('../../context/ToastContext', () => ({ useToast: () => toast }))
vi.mock('../../shell/crumbs', () => ({ usePageCrumb: () => {} }))

const api = vi.hoisted(() => ({
  fetchVillages: vi.fn(), fetchSheet: vi.fn(), reviewFilings: vi.fn(), fetchEmail: vi.fn(), downloadEvidence: vi.fn(),
}))
vi.mock('./api', () => ({
  ...api,
  downloadAttachment: vi.fn(),
  REVIEW_PATH: '/acceptance/letters/review',
  evidenceUrl: (id) => `/api/v1/acceptance/my-work/evidence/${id}`,
  attachmentUrl: (id, i) => `/api/v1/acceptance/my-work/evidence/${id}/email/attachments/${i}`,
}))
vi.mock('../filing/api', () => ({
  fetchCategories: vi.fn().mockResolvedValue([
    { id: 1, code: 'contractor', label: 'Contractor' }, { id: 2, code: 'cpg_power', label: 'CPG Power' },
  ]),
}))
vi.mock('../../lib/reasons', async () => {
  const { pickerReasons } = await import('../../../e2e/workFixtures.js')
  return { useReasons: () => pickerReasons('validation-return') }
})
vi.mock('../mywork/api', () => ({ sendNow: vi.fn(), REVIEW_PATH: '/acceptance/letters/review' }))

const ValidationPage = (await import('./ValidationPage')).default
const HOLD = 6000

const tech = (t, claimed_status) => ({ tech: t, requested: true, claimed_status })
const row = (id, letterId, extra = {}) => ({
  submission_id: id, version: 2, letter_id: letterId, village_id: id, village_name: `روستا ${id}`,
  village_code: `V-${id}`, site_code: 'ESF-118', province: 'اصفهان', contractor: 'Contractor A',
  techs: [tech('2G', 'approved'), tech('3G', 'approved')], has_rejection: false, has_evidence: true,
  late: false, proposed_category: null, ...extra,
})
const letter = (id, extra = {}) => ({
  id, number: id, date: '2026-11-28', date_shamsi: '1405/09/07', contractor: 'Contractor A', villages: 2,
  late: false, due_days: 3, evidence: [{ id: 11, kind: 'scan', viewer: 'pdf', filename: 'letter.pdf' }], ...extra,
})

function payload() {
  return {
    authority: 'ICT', sla_days: 5, area: ['اصفهان', 'یزد'], regions: [], contractors: [],
    counts: { villages: 3, letters: 2, late: 1 },
    letters: [
      letter('9870', { late: true, due_days: -2, evidence: [
        { id: 11, kind: 'scan', viewer: 'pdf', filename: 'letter.pdf' },
        { id: 12, kind: 'attachment', viewer: 'file', filename: 'villages.xlsx' }] }),
      letter('9941', { villages: 1 }),
    ],
    letter_options: [{ id: '9870', late: true }, { id: '9941', late: false }],
    rows: [
      row(101, '9870', { has_rejection: true, techs: [tech('2G', 'approved'), tech('3G', 'rejected')], proposed_category: 'contractor' }),
      row(102, '9870', { techs: [tech('2G', 'approved'), tech('3G', null)] }),
      row(201, '9941'),
    ],
  }
}

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ shouldAdvanceTime: true })
  auth.role = 'Coordinator'
  for (const fn of [...Object.values(api), ...Object.values(toast)]) fn.mockReset()
  api.fetchVillages.mockResolvedValue(payload())
  api.reviewFilings.mockResolvedValue({ results: [] })
  api.fetchSheet.mockResolvedValue({ sheet: 'Sheet1', columns: ['A', 'B'], rows: [['Code', 'Result'], ['V-102', 'OK']], truncated: false })
})
afterEach(() => vi.useRealTimers())

async function open(authority = 'ICT') {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  render(<MemoryRouter><ValidationPage authority={authority} /></MemoryRouter>)
  await screen.findByText('V-101')
  return user
}
const rowOf = (code) => screen.getByText(code, { selector: '.vx-place bdi' }).closest('tr')
const passTheHold = () => act(async () => { vi.advanceTimersByTime(HOLD + 300) })

describe('the village inbox', () => {
  it('shows the counts, the coordinator area and groups villages under letters, late first', async () => {
    await open()
    expect(screen.getByRole('heading', { name: 'ICT validation' })).toBeInTheDocument()
    expect(screen.getByText('اصفهان · یزد')).toBeInTheDocument()
    const groups = screen.getAllByRole('button', { name: /^Letter / })
    expect(groups.map((b) => b.textContent)).toEqual(['Letter ۹۸۷۰', 'Letter ۹۹۴۱'])
    expect(screen.getByText('2 days late')).toBeInTheDocument()
    expect(screen.queryByRole('radiogroup')).toBeNull()      // no By letter / By site switch
  })

  it('a letter checkbox selects its villages and shows mixed when partly selected', async () => {
    const user = await open()
    const box = screen.getByRole('checkbox', { name: 'Select letter 9870' })
    await user.click(screen.getByRole('checkbox', { name: 'Select V-101' }))
    expect(box.indeterminate).toBe(true)
    await user.click(box)
    expect(screen.getByRole('checkbox', { name: 'Select V-102' })).toBeChecked()
    expect(screen.getByText('selected').parentElement).toHaveTextContent('2 selected')
    expect(screen.getByRole('button', { name: /^Confirm selected/ })).toBeInTheDocument()
  })

  it('shows filed techs and the proposed category for a rejected village', async () => {
    await open()
    expect(within(rowOf('V-101')).getByRole('combobox', { name: 'Category for V-101' })).toHaveValue('contractor')
    expect(within(rowOf('V-102')).getByTitle('3G not filed')).toBeInTheDocument()
  })
})

describe('the row and the letter panel (UEP-39)', () => {
  it('shows the full name, then code, site and province', async () => {
    await open()
    expect(within(rowOf('V-101')).getByText('روستا 101')).toBeInTheDocument()
    expect(rowOf('V-101').querySelector('.vx-place')).toHaveTextContent('V-101 · site ESF-118 · اصفهان')
  })

  it('labels Confirm and Return on every row', async () => {
    await open()
    expect(screen.getByRole('button', { name: 'Confirm V-102' })).toHaveTextContent('Confirm')
    expect(screen.getByRole('button', { name: 'Return V-102' })).toHaveTextContent('Return')
  })

  it('keeps only the villages with a rejection, without asking the server again', async () => {
    const user = await open()
    const reads = api.fetchVillages.mock.calls.length
    await user.click(screen.getByRole('button', { name: 'With a rejection' }))
    expect(screen.getByText('V-101')).toBeInTheDocument()
    expect(screen.queryByText('V-102')).toBeNull()
    expect(api.fetchVillages.mock.calls).toHaveLength(reads)
  })

  it('hides the letter, and remembers it for that user', async () => {
    const user = await open()
    await user.click(screen.getByRole('button', { name: 'Hide letter' }))
    expect(screen.queryByRole('region', { name: 'Letter 9870' })).toBeNull()
    cleanup()
    await open()
    expect(screen.queryByRole('region', { name: 'Letter 9870' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Show letter' }))
    expect(screen.getByRole('region', { name: 'Letter 9870' })).toBeInTheDocument()
  })

  it('opening a letter from the list shows the panel again', async () => {
    const user = await open()
    await user.click(screen.getByRole('button', { name: 'Hide letter' }))
    await user.click(screen.getByRole('button', { name: 'Letter ۹۹۴۱' }))
    expect(screen.getByRole('region', { name: 'Letter 9941' })).toBeInTheDocument()
  })

  it('says how to act on several when nothing is ticked', async () => {
    await open()
    expect(screen.getByText('Tick villages to act on several at once')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /selected$/ })).toBeNull()
  })

  it('is the same page for CRA', async () => {
    const user = await open('CRA')
    expect(screen.getByRole('heading', { name: 'CRA validation' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Confirm V-201' }))
    await passTheHold()
    expect(api.reviewFilings).toHaveBeenCalledWith({
      authority: 'CRA', decision: 'confirm', items: [{ submission_id: 201, version: 2 }],
    })
  })
})

describe('confirm, return and undo', () => {
  it('confirms one row after the hold, with its version and the changed category', async () => {
    const user = await open()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Category for V-101' }), 'cpg_power')
    await user.click(screen.getByRole('button', { name: 'Confirm V-101' }))
    expect(screen.getByRole('status')).toHaveTextContent('Confirmed 1 village')
    expect(api.reviewFilings).not.toHaveBeenCalled()
    await passTheHold()
    expect(api.reviewFilings).toHaveBeenCalledWith({
      authority: 'ICT', decision: 'confirm', items: [{ submission_id: 101, version: 2, category: 'cpg_power' }],
    })
  })

  it('confirms a batch with C, and Undo within the hold sends nothing', async () => {
    const user = await open()
    await user.click(screen.getByRole('checkbox', { name: 'Select letter 9870' }))
    fireEvent.keyDown(window, { key: 'c' })
    expect(screen.getByRole('status')).toHaveTextContent('Confirmed 2 villages')
    await act(async () => { vi.advanceTimersByTime(300) })
    expect(screen.queryByText('V-101')).toBeNull()
    await user.click(screen.getByRole('button', { name: /Undo/ }))
    await passTheHold()
    expect(api.reviewFilings).not.toHaveBeenCalled()
    expect(screen.getByText('V-101')).toBeInTheDocument()
  })

  it('Return needs a reason and sends it with the note for every village', async () => {
    const user = await open()
    await user.click(screen.getByRole('checkbox', { name: 'Select V-101' }))
    await user.click(screen.getByRole('checkbox', { name: 'Select V-201' }))
    await user.click(screen.getByRole('button', { name: 'Return selected' }))
    const panel = screen.getByRole('form', { name: 'Return villages' })
    expect(within(panel).getByText('2 villages go back to the contractor')).toBeInTheDocument()
    const send = within(panel).getByRole('button', { name: 'Return 2' })
    expect(send).toBeDisabled()
    await user.selectOptions(within(panel).getByRole('combobox', { name: /Return reason/ }), 'Wrong attachment')
    await user.type(within(panel).getByRole('textbox', { name: 'Note' }), 'send a clearer copy')
    await user.click(send)
    await passTheHold()
    expect(api.reviewFilings).toHaveBeenCalledWith({
      authority: 'ICT', decision: 'return', shared_reason: 'Wrong attachment · send a clearer copy',
      items: [{ submission_id: 101, version: 2 }, { submission_id: 201, version: 2 }],
    })
  })

  it('offers four return reasons, and Other needs a note', async () => {
    const user = await open()
    await user.click(screen.getByRole('checkbox', { name: 'Select V-101' }))
    await user.click(screen.getByRole('button', { name: 'Return selected' }))
    const panel = screen.getByRole('form', { name: 'Return villages' })
    expect(within(panel).getByText('1 village goes back to the contractor')).toBeInTheDocument()
    const reason = within(panel).getByRole('combobox', { name: /Return reason/ })
    expect([...reason.options].map((o) => o.value).filter(Boolean)).toEqual(
      ['Letter missing', 'Attachment missing', 'Wrong attachment', 'Other'])
    const send = within(panel).getByRole('button', { name: 'Return 1' })
    await user.selectOptions(reason, 'Letter missing')
    expect(send).toBeEnabled()
    await user.selectOptions(reason, 'Other')
    expect(send).toBeDisabled()
    const note = within(panel).getByRole('textbox', { name: /Note/ })
    await user.type(note, '   ')
    expect(send).toBeDisabled()
    await user.type(note, 'stamp is missing')
    expect(send).toBeEnabled()
  })

  it('a 409 says who decided it and reloads', async () => {
    const user = await open()
    api.reviewFilings.mockRejectedValue({ response: { status: 409, data: { detail: { errors: [
      { code: 'stale', submission_id: 201, decided_by: 'PM', decided_at: '2026-11-29T08:00:00Z' }] } } } })
    await user.click(screen.getByRole('button', { name: 'Confirm V-201' }))
    await passTheHold()
    expect(toast.info).toHaveBeenCalledWith(expect.stringMatching(/^1 already decided by PM/))
  })
})

describe('the letter viewer', () => {
  it('opens the focused village\'s letter fitted to the width, with an Excel tab only when there is an xlsx', async () => {
    const user = await open()
    const viewer = screen.getByRole('region', { name: 'Letter 9870' })
    expect(viewer.querySelector('iframe')).toHaveAttribute('src', '/api/v1/acceptance/my-work/evidence/11#page=1&view=FitH')
    await user.click(within(viewer).getByRole('tab', { name: /xlsx/ }))
    expect(await within(viewer).findByText('V-102')).toBeInTheDocument()
    await user.click(rowOf('V-201'))
    const other = screen.getByRole('region', { name: 'Letter 9941' })
    expect(within(other).queryByRole('tab', { name: /xlsx/ })).toBeNull()
  })

  it('highlights the focused village\'s row in the Excel grid', async () => {
    const user = await open()
    await user.click(rowOf('V-102'))
    const viewer = screen.getByRole('region', { name: 'Letter 9870' })
    await user.click(within(viewer).getByRole('tab', { name: /xlsx/ }))
    expect((await within(viewer).findByText('V-102')).closest('tr')).toHaveClass('is-hit')
  })

  it('full screen closes on Esc and gives focus back to its button', async () => {
    const user = await open()
    const button = screen.getByRole('button', { name: 'Full screen' })
    await user.click(button)
    expect(screen.getByRole('dialog', { name: /full screen/ })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(button).toHaveFocus()
  })
})

describe('the model', () => {
  const rows = [row(1, 'A'), row(2, 'A'), row(3, 'B')]
  it('groups rows by letter and hides held ones', () => {
    const g = groupByLetter([letter('A'), letter('B')], rows, new Set([3]))
    expect(g.map((x) => [x.letter.id, x.rows.length])).toEqual([['A', 2]])
  })
  it('toggles a whole letter', () => {
    const a = rows.slice(0, 2)
    const on = toggleLetter(new Set([1]), a)
    expect(letterState(a, on)).toBe('all')
    expect(letterState(a, toggleLetter(on, a))).toBe('none')
  })
  it('sends a category only where the reviewer changed a rejected village\'s proposal', () => {
    const body = reviewBody({
      authority: 'ICT', decision: 'confirm',
      rows: [row(1, 'A', { has_rejection: true, proposed_category: 'contractor' }), row(2, 'A', { has_rejection: true, proposed_category: 'contractor' })],
      categories: { 1: 'contractor', 2: 'cpg_power' },
    })
    expect(body.items).toEqual([{ submission_id: 1, version: 2 }, { submission_id: 2, version: 2, category: 'cpg_power' }])
  })
  it('finds the Excel row whose cell equals the village code', () => {
    expect(matchRow({ rows: [['x'], ['  v-9 ', 'ok']] }, 'V-9')).toBe(1)
    expect(matchRow({ rows: [['V-90']] }, 'V-9')).toBe(-1)
  })
})

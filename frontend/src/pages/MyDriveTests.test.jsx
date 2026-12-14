// My drive tests (UEP-34): the list and its order, the panel, the date typed or
// picked, sending it, the locked state after, and the keyboard-only flow.
//
// ReturnToCoordinatorForm is the real one: it must keep working under the new
// Send button without ever sending the drive test.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axe from 'axe-core'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockApi = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('../api/client', () => ({ default: mockApi }))
vi.mock('../context/AuthContext', () => ({
  useAuth: () => globalThis.withSeededAccess({ user: { role: { name: 'Contractor' } } }),
}))
vi.mock('../context/ToastContext', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}))
vi.mock('../components/SiteHistoryDrawer', () => ({ default: () => null }))

const MyDriveTests = (await import('./MyDriveTests')).default

const site = (id, code, extra) => ({
  work_item_id: id, site_code: code, province: 'کرمان', site_type: 'New site',
  requested_technologies: ['3G', '4G'], on_air_date: '2026-10-05', sla_days: 14,
  villages: [{ id: id * 10, code: `V${id}`, name: 'گلزار' }],
  status: 'with_contractor', sent_back_comment: null, ...extra,
})

const TODO_ROWS = [
  site(1, 'SITE-1', { days_since_assigned: 8 }),
  site(2, 'SITE-2', { days_since_assigned: 17, status: 'sent_back', sent_back_comment: 'Route coverage incomplete' }),
  site(3, 'SITE-3', { days_since_assigned: 12 }),
]

// The same sites, none sent back: a first submission is date-only (UEP-34).
const FIRST_ROWS = TODO_ROWS.map((r) => ({ ...r, status: 'with_contractor', sent_back_comment: null }))

const SUBMITTED_ROWS = [
  site(4, 'SITE-4', {
    drive_test_id: 7, execution_date: '2026-11-24',
    submitted_at: '2026-11-25T08:00:00Z', days_waiting: 6,
  }),
]

function mockQueue({ todo = TODO_ROWS, submitted = SUBMITTED_ROWS } = {}) {
  mockApi.get.mockImplementation((url, config) => {
    if (url === '/drive-tests/my/counts') {
      return Promise.resolve({ data: { todo: todo.length, submitted: submitted.length } })
    }
    if (url === '/drive-tests/my/queue') {
      return Promise.resolve({ data: config?.params?.tab === 'submitted' ? submitted : todo })
    }
    return Promise.resolve({ data: [] })
  })
}

beforeEach(() => {
  // 1 December 2026 in Tehran; only the clock is faked, so timers still run.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-01T09:00:00Z'))
  mockApi.get.mockReset()
  mockApi.post.mockReset()
  mockApi.post.mockResolvedValue({ data: { status: 'ok' } })
})
afterEach(() => vi.useRealTimers())

async function renderPage(initialPath = '/my-drive-tests') {
  const view = render(
    <MemoryRouter initialEntries={[initialPath]}>
      <MyDriveTests />
    </MemoryRouter>,
  )
  await act(async () => {})
  return view
}

const panel = () => screen.getByRole('complementary')
const dateInput = () => screen.getByRole('textbox', { name: 'Drive test date' })
// UEP-52: every village needs its SSV report, so Send first gets one each.
const attachSsv = () => {
  const bulk = panel().querySelector('input[type="file"][multiple]')
  const codes = [...panel().querySelectorAll('.ssv-village small')].map((n) => n.textContent.replace('Village ', ''))
  const files = codes.map((c) => new File(['x'], `${c}.pdf`, { type: 'application/pdf' }))
  if (files.length && !panel().querySelector('.ssv-file')) fireEvent.change(bulk, { target: { files } })
}
const send = () => {
  attachSsv()
  return screen.getByRole('button', { name: 'Send for approval' })
}
/** The upload the page made: its path and the plain fields of its form. */
const uploaded = (id) => {
  const call = mockApi.post.mock.calls.find(([url]) => url === `/work-items/${id}/drive-test/upload`)
  return { url: call?.[0], fields: call ? Object.fromEntries([...call[1].entries()].filter(([k]) => k !== 'files' && k !== 'village_ids')) : null }
}

describe('the list', () => {
  it('has the five columns and puts late sites first', async () => {
    mockQueue()
    await renderPage()
    const table = screen.getByRole('table', { name: 'To do' })
    expect(within(table).getAllByRole('columnheader').map((c) => c.textContent))
      .toEqual(['Site ID', 'Province', 'Villages', 'Technology', 'Due'])
    const ids = within(table).getAllByRole('row').slice(1)
      .map((r) => within(r).getByRole('button').textContent)
    expect(ids).toEqual(['SITE-2', 'SITE-3', 'SITE-1'])
    expect(within(table).getByText('Late 3 d')).toHaveClass('is-late')
    expect(within(table).getByText('Due in 2 d')).toHaveClass('is-soon')
    expect(within(table).getByText('Due in 6 d')).toHaveClass('is-later')
    expect(within(table).getByText('Sent back')).toBeInTheDocument()
  })

  it('opens the first site, and another when its row is clicked', async () => {
    mockQueue()
    await renderPage()
    expect(within(panel()).getByRole('heading', { name: 'SITE-2' })).toBeInTheDocument()
    expect(within(panel()).getByText('Route coverage incomplete')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'SITE-1' }))
    expect(within(panel()).getByRole('heading', { name: 'SITE-1' })).toBeInTheDocument()
    expect(within(panel()).queryByText('Route coverage incomplete')).not.toBeInTheDocument()
  })

  it('closes the panel on its close button', async () => {
    mockQueue()
    await renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Close panel' }))
    expect(within(panel()).getByText('Select a site.')).toBeInTheDocument()
  })

  it('switches to Submitted, where the panel is locked', async () => {
    mockQueue()
    await renderPage()
    await userEvent.click(screen.getByRole('tab', { name: /Submitted/ }))
    expect(screen.getByText('DT 24 Nov 2026 · waiting 6 d')).toBeInTheDocument()
    expect(within(panel()).getByText('Waiting for approval')).toBeInTheDocument()
    expect(within(panel()).getByText('24 Nov 2026')).toBeInTheDocument()
    expect(within(panel()).getByText('25 Nov 2026')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Drive test date' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send for approval' })).not.toBeInTheDocument()
  })

  it('narrows to a ticket’s rows and shows all again', async () => {
    mockQueue()
    await renderPage('/my-drive-tests?status=sent_back')
    expect(screen.queryByRole('button', { name: 'SITE-1' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show all' }))
    expect(screen.getByRole('button', { name: 'SITE-1' })).toBeInTheDocument()
  })

  it.each([
    ['/my-drive-tests', { todo: [] }, 'No sites waiting for a drive test.'],
    ['/my-drive-tests?tab=submitted', { submitted: [] }, 'Nothing waiting for approval.'],
  ])('says when %s is empty', async (path, queues, text) => {
    mockQueue(queues)
    await renderPage(path)
    expect(screen.getByText(text)).toBeInTheDocument()
  })
})

describe('the drive test date', () => {
  it('starts empty and asks for nothing else', async () => {
    mockQueue({ todo: FIRST_ROWS })
    await renderPage()
    expect(dateInput()).toHaveValue('')
    expect(within(panel()).getAllByRole('textbox')).toHaveLength(1)
    expect(panel().querySelector('textarea')).toBeNull()
    expect(screen.getByRole('button', { name: 'Send for approval' })).toBeDisabled()
    expect(within(panel()).getByText('Locked after sending')).toBeInTheDocument()
    expect(panel()).toHaveTextContent('On air 5 Oct 2026')
  })

  it.each(['28 Nov 2026', '2026-11-28', '28/11/2026'])('reads %s', async (typed) => {
    mockQueue({ todo: FIRST_ROWS })
    await renderPage()
    await userEvent.type(dateInput(), typed)
    expect(within(panel()).getByText('3 days ago')).toBeInTheDocument()
    await userEvent.tab()
    expect(dateInput()).toHaveValue('28 Nov 2026')
    await userEvent.click(send())
    await act(async () => {})
    expect(uploaded(2).fields).toEqual({ execution_date: '2026-11-28' })
  })

  it.each([
    ['', 'Enter the drive test date'],
    ['next week', 'Enter a date like 28 Nov 2026'],
    ['31/11/2026', 'Enter a date like 28 Nov 2026'],
    ['2 Dec 2026', "The date can't be in the future"],
    ['4 Oct 2026', "The date can't be before on air (5 Oct 2026)"],
  ])('refuses "%s" on Send', async (typed, message) => {
    mockQueue({ todo: FIRST_ROWS })
    await renderPage()
    if (typed) await userEvent.type(dateInput(), typed)
    await userEvent.click(send())
    expect(screen.getByRole('alert')).toHaveTextContent(message)
    expect(dateInput()).toHaveAttribute('aria-invalid', 'true')
    expect(dateInput()).toHaveFocus()
    expect(mockApi.post).not.toHaveBeenCalled()
  })

  it('shows no error while typing, then shows it on leaving the field', async () => {
    mockQueue({ todo: FIRST_ROWS })
    await renderPage()
    await userEvent.type(dateInput(), '2 Dec')
    expect(screen.getByRole('alert')).toHaveTextContent('')
    fireEvent.blur(dateInput())
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a date like 28 Nov 2026')
  })

  it('counts today in Tehran, not where the browser is', async () => {
    vi.setSystemTime(new Date('2026-11-30T21:00:00Z')) // already 1 Dec in Tehran
    mockQueue({ todo: FIRST_ROWS })
    await renderPage()
    await userEvent.type(dateInput(), '1 Dec 2026')
    expect(within(panel()).getByText('Today')).toBeInTheDocument()
  })

  it('has a calendar from Saturday, closed to the future and to days before on air', async () => {
    mockQueue({ todo: FIRST_ROWS })
    await renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Choose date from calendar' }))
    const calendar = screen.getByRole('dialog', { name: 'Choose drive test date' })
    expect(calendar.querySelector('.dtc-week').textContent).toBe('SaSuMoTuWeThFr')
    expect(within(calendar).getByRole('button', { name: '1 Dec 2026, today' })).toBeEnabled()
    expect(within(calendar).getByRole('button', { name: '2 Dec 2026' })).toBeDisabled()
    const back = within(calendar).getByRole('button', { name: 'Previous month' })
    await userEvent.click(back)
    await userEvent.click(back)
    expect(within(calendar).getByRole('button', { name: '4 Oct 2026' })).toBeDisabled()
    expect(within(calendar).getByRole('button', { name: '5 Oct 2026' })).toBeEnabled()
    expect(back).toHaveAttribute('aria-disabled', 'true')
  })

  it.each([['Today', '1 Dec 2026'], ['Yesterday', '30 Nov 2026']])('fills %s', async (name, shown) => {
    mockQueue({ todo: FIRST_ROWS })
    await renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Choose date from calendar' }))
    const calendar = screen.getByRole('dialog')
    await userEvent.click(within(calendar).getByRole('button', { name }))
    expect(dateInput()).toHaveValue(shown)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows the server’s reason under the field', async () => {
    mockQueue({ todo: FIRST_ROWS })
    mockApi.post.mockRejectedValue({ response: { data: { detail: 'A drive test is already waiting.' } } })
    await renderPage()
    await userEvent.type(dateInput(), '28 Nov 2026')
    await userEvent.click(send())
    await act(async () => {})
    expect(screen.getByRole('alert')).toHaveTextContent('A drive test is already waiting.')
  })
})

describe('after sending', () => {
  it('locks the panel, takes the row off To do and reloads', async () => {
    mockQueue({ todo: FIRST_ROWS })
    await renderPage()
    await userEvent.type(dateInput(), '28 Nov 2026')
    mockQueue({ todo: TODO_ROWS.filter((r) => r.work_item_id !== 2) })
    mockApi.get.mockClear()
    await userEvent.click(send())
    await act(async () => {})

    expect(screen.queryByRole('button', { name: 'SITE-2' })).not.toBeInTheDocument()
    expect(within(panel()).getByRole('status')).toHaveTextContent('Sent for approval.')
    expect(within(panel()).getByText('Waiting for approval')).toBeInTheDocument()
    expect(within(panel()).getByText('28 Nov 2026')).toBeInTheDocument()
    expect(within(panel()).getByText('1 Dec 2026')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Drive test date' })).not.toBeInTheDocument()
    expect(mockApi.get).toHaveBeenCalledWith('/drive-tests/my/counts')
  })

  it('still hands a site back to the coordinator, without sending a drive test', async () => {
    mockQueue({ todo: FIRST_ROWS })
    await renderPage()
    await userEvent.click(screen.getByRole('button', { name: /Can't proceed with this site\?/ }))
    await userEvent.type(screen.getByPlaceholderText(/Describe why/), 'Access road is closed')
    await userEvent.click(screen.getByRole('button', { name: 'Return to coordinator' }))
    await userEvent.click(screen.getByRole('button', { name: 'Yes, return it' }))
    await act(async () => {})
    expect(mockApi.post).toHaveBeenCalledTimes(1)
    expect(mockApi.post).toHaveBeenCalledWith(
      '/work-items/2/return-to-coordinator', { reason: 'Access road is closed' },
    )
  })
})

describe('resending a sent-back drive test (UEP-40)', () => {
  const comment = () => screen.getByRole('textbox', { name: /What did you change\?/ })

  it('asks what changed, required, only on a sent-back site', async () => {
    mockQueue()
    await renderPage()
    expect(comment()).toHaveAttribute('aria-required', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'SITE-1' }))
    expect(screen.queryByRole('textbox', { name: /What did you change\?/ })).not.toBeInTheDocument()
  })

  it('says what to fix on Send, then sends the date and the comment', async () => {
    mockQueue()
    await renderPage()
    await userEvent.type(dateInput(), '28 Nov 2026')
    await userEvent.click(send())
    expect(mockApi.post).not.toHaveBeenCalled()
    expect(within(panel()).getByText('Say what you changed before sending it again.')).toBeInTheDocument()
    expect(comment()).toHaveFocus()
    await userEvent.type(comment(), '  Drove the whole route again  ')
    await userEvent.click(send())
    await act(async () => {})
    expect(uploaded(2).fields).toEqual({ execution_date: '2026-11-28', comment: 'Drove the whole route again' })
  })

  it('shows the problem after leaving the box empty', async () => {
    mockQueue()
    await renderPage()
    await userEvent.click(comment())
    await userEvent.tab()
    expect(comment()).toHaveAttribute('aria-invalid', 'true')
  })
})

describe('keyboard only', () => {
  const tabTo = async (user, target) => {
    for (let i = 0; i < 40 && document.activeElement !== target(); i += 1) await user.tab()
    expect(target()).toHaveFocus()
  }

  it('types the date, opens the calendar, picks, escapes and sends', async () => {
    mockQueue({ todo: FIRST_ROWS })
    await renderPage()
    const user = userEvent.setup()
    await tabTo(user, dateInput)
    await user.keyboard('28 Nov 2026')
    const toggle = () => screen.getByRole('button', { name: 'Choose date from calendar' })
    await user.tab()
    expect(toggle()).toHaveFocus()

    await user.keyboard('{Enter}')
    expect(screen.getByRole('button', { name: '28 Nov 2026' })).toHaveFocus()
    await user.keyboard('{ArrowLeft}{Enter}')
    expect(dateInput()).toHaveValue('27 Nov 2026')
    expect(toggle()).toHaveFocus()

    await user.keyboard('{Enter}')
    await user.keyboard('{ArrowDown}')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(toggle()).toHaveFocus()
    expect(dateInput()).toHaveValue('27 Nov 2026')

    await tabTo(user, send)
    await user.keyboard('{Enter}')
    await act(async () => {})
    expect(uploaded(2).fields).toEqual({ execution_date: '2026-11-27' })
  })
})

describe('accessibility', () => {
  // Contrast needs a real browser; jsdom reports it as incomplete.
  const RULES = {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    rules: { 'color-contrast': { enabled: false } },
  }
  const violations = async (container) => (await axe.run(container, RULES)).violations
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`)

  it('has no axe violations: the list, the panel and the open calendar', async () => {
    mockQueue()
    const { container } = await renderPage()
    expect(await violations(container)).toEqual([])
    await userEvent.click(screen.getByRole('button', { name: 'Choose date from calendar' }))
    expect(await violations(container)).toEqual([])
  })

  it('has no axe violations on a sent drive test', async () => {
    mockQueue()
    const { container } = await renderPage('/my-drive-tests?tab=submitted')
    expect(await violations(container)).toEqual([])
  })
})

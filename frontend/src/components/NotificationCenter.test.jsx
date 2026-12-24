// UEP-41: the notification center (was UEP-37's Updates bell). Read state is
// the server's; the bell counts what it says is unread, and reading is
// optimistic with a rollback.
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axe from 'axe-core'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const client = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('../api/client', () => ({ default: client }))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }))
vi.mock('../context/ToastContext', () => ({ useToast: () => toast }))

const NotificationCenter = (await import('./NotificationCenter')).default
const lib = await import('../lib/notifications')

const NOW = new Date(2026, 11, 3, 12, 0) // Thursday 3 Dec 2026
const at = (d, h = 10, m = 5) => new Date(2026, 11, d, h, m).toISOString()
const village = (key, d, extra = {}) => ({
  key, kind: 'returned', title: 'CRA returned ·', place: 'صیادلر', sub: 'Wrong attachment · by Sara', at: at(d), unread: true,
  target: { page: 'filing', authority: 'CRA', village_id: 12 }, ...extra,
})
const site = (key, d, extra = {}) => ({
  key, kind: 'dt_sent_back', title: 'Drive test sent back · CE0131', place: null, sub: 'Route incomplete · round 2', at: at(d), unread: false,
  target: { page: 'drive_test', site_code: 'CE0131', work_item_id: 31 }, ...extra,
})
const feed = (items, extra = {}) => ({ items, unread_count: items.filter((i) => i.unread).length, enabled: true, ...extra })
const serve = (data) => client.get.mockResolvedValue({ data })
const draw = (role = 'Contractor') => render(<MemoryRouter><NotificationCenter user={{ id: 7, role: { name: role } }} /></MemoryRouter>)

beforeEach(() => { vi.clearAllMocks(); client.post.mockResolvedValue({}) })
afterEach(() => vi.useRealTimers())

describe('notifications model', () => {
  it('groups Today, Earlier this week (from Saturday) and Earlier', () => {
    expect(lib.groupOf(at(3), NOW)).toBe('Today')
    expect(lib.groupOf(new Date(2026, 10, 28, 9).toISOString(), NOW)).toBe('Earlier this week')
    expect(lib.groupOf(new Date(2026, 10, 27, 9).toISOString(), NOW)).toBe('Earlier')
    expect(lib.grouped([village('a', 3), site('b', 1), site('c', 1)], NOW).map((g) => [g.name, g.items.length]))
      .toEqual([['Today', 1], ['Earlier this week', 2]])
  })

  it('words the time, the badge and the bell', () => {
    expect(lib.timeLabel(at(3, 9, 7), NOW)).toBe('09:07')
    expect(lib.timeLabel(at(2), NOW)).toBe('2 Dec')
    expect(lib.badgeText(9)).toBe('9')
    expect(lib.badgeText(10)).toBe('9+')
    expect(lib.bellLabel(3)).toBe('Notifications, 3 unread')
  })

  it('opens the village filing page, or the right drive test page for the role', () => {
    expect(lib.targetPath(village('a', 3), true)).toBe('/filing/cra?village=12')
    expect(lib.targetPath({ target: { page: 'monthly_plan', year: 1405, month: 10 } })).toBe('/monthly-plan?year=1405&month=10')
    expect(lib.targetPath(site('b', 3), true)).toBe('/my-drive-tests?tab=todo&item=31')
    expect(lib.targetPath(site('b', 3, { kind: 'dt_confirmed' }), true)).toBe('/filing/ict')
    expect(lib.targetPath(site('b', 3, { kind: 'dt_submitted' }), false)).toBe('/drive-test?tab=tests&q=CE0131')
  })

  it('gives every kind a tile whose icon repeats its colour', () => {
    expect(lib.tileOf('returned')).toEqual({ tone: 'danger', icon: 'undo' })
    expect(lib.tileOf('rejected')).toEqual({ tone: 'danger', icon: 'close' })
    expect(lib.tileOf('dt_confirmed')).toEqual({ tone: 'success', icon: 'checkmark' })
    expect(lib.tileOf('filing_to_check')).toEqual({ tone: 'waiting', icon: 'time' })
    expect(lib.tileOf('comment')).toEqual({ tone: 'neutral', icon: 'chat' })
  })
})

describe('NotificationCenter', () => {
  it('shows no bell for a role the server leaves out (Viewer, regional manager)', async () => {
    serve({ items: [], unread_count: 0, enabled: false })
    draw('Viewer')
    await waitFor(() => expect(client.get).toHaveBeenCalledWith('/me/notifications/feed', undefined))
    expect(screen.queryByRole('button', { name: /Notifications/ })).toBeNull()
  })

  it('shows the unread count, groups the rows and links each to its page', async () => {
    const user = userEvent.setup()
    serve(feed([village('a', new Date().getDate()), site('b', 1)]))
    draw()
    const bell = await screen.findByRole('button', { name: 'Notifications, 1 unread' })
    await user.click(bell)
    const panel = screen.getByRole('dialog', { name: 'Notifications' })
    expect(within(panel).getByText('صیادلر').closest('a')).toHaveAttribute('href', '/filing/cra?village=12')
    expect(within(panel).getByText('Drive test sent back · CE0131').closest('a')).toHaveAttribute('href', '/my-drive-tests?tab=todo&item=31')
    expect(within(panel).getByText('Last 30 days')).toBeInTheDocument()
  })

  it('filters to unread, and says when there is nothing left', async () => {
    const user = userEvent.setup()
    serve(feed([site('b', 1)]))
    draw()
    await user.click(await screen.findByRole('button', { name: 'Notifications, 0 unread' }))
    await user.click(screen.getByRole('tab', { name: /Unread/ }))
    expect(screen.getByText('You’re all caught up.')).toBeInTheDocument()
  })

  it('marks a row read when it is opened, and everything on Mark all as read', async () => {
    const user = userEvent.setup()
    serve(feed([village('a', 3), village('c', 2, { key: 'c' })]))
    draw()
    await user.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }))
    await user.click(screen.getAllByText('صیادلر')[0].closest('a'))
    expect(client.post).toHaveBeenCalledWith('/me/notifications/read', { keys: ['a'] })
    const bell = await screen.findByRole('button', { name: 'Notifications, 1 unread' })
    await user.click(bell)
    await user.click(screen.getByRole('button', { name: 'Mark all as read' }))
    expect(client.post).toHaveBeenCalledWith('/me/notifications/read-all')
    expect(await screen.findByRole('button', { name: 'Notifications, 0 unread' })).toBeInTheDocument()
  })

  it('puts the count back, with a toast, when marking fails', async () => {
    const user = userEvent.setup()
    client.post.mockRejectedValue(new Error('offline'))
    serve(feed([village('a', 3)]))
    draw()
    await user.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }))
    await user.click(screen.getByRole('button', { name: 'Mark all as read' }))
    expect(await screen.findByRole('button', { name: 'Notifications, 1 unread' })).toBeInTheDocument()
    expect(toast.error).toHaveBeenCalled()
  })

  it('closes on Escape and gives focus back to the bell', async () => {
    const user = userEvent.setup()
    serve(feed([village('a', 3)]))
    draw()
    const bell = await screen.findByRole('button', { name: 'Notifications, 1 unread' })
    await user.click(bell)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(bell).toHaveFocus()
  })

  it('has no axe violations with the panel open', async () => {
    const user = userEvent.setup()
    serve(feed([village('a', 3), site('b', 1)]))
    const { container } = draw()
    await user.click(await screen.findByRole('button', { name: /Notifications/ }))
    const RULES = {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
      rules: { 'color-contrast': { enabled: false } },
    }
    expect((await axe.run(container, RULES)).violations.map((v) => v.id)).toEqual([])
  })
})

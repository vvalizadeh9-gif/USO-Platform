// UEP-37: the Updates bell counts what is newer than the last time it was opened.
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const client = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('../api/client', () => ({ default: client }))

const UpdatesBell = (await import('./UpdatesBell')).default
const { unreadCount } = await import('../lib/unreadCount')

const item = (id, at, extra = {}) => ({
  id, at, kind: 'comment', text: `note ${id}`, by: 'Sara', village_id: id, village: `V${id}`, village_code: `C-${id}`, authority: 'ICT', ...extra,
})
const renderBell = () => render(<MemoryRouter><UpdatesBell user={{ id: 7 }} /></MemoryRouter>)

beforeEach(() => { localStorage.clear(); vi.clearAllMocks() })

describe('unreadCount', () => {
  it('counts everything before the first look, then only what is newer', () => {
    const items = [item(2, '2026-12-02T10:00:00'), item(1, '2026-12-01T10:00:00')]
    expect(unreadCount(items, null)).toBe(2)
    expect(unreadCount(items, '2026-12-01T10:00:00')).toBe(1)
    expect(unreadCount(items, '2026-12-02T10:00:00')).toBe(0)
  })
})

describe('UpdatesBell', () => {
  it('shows nothing for a role with no updates', async () => {
    client.get.mockResolvedValue({ data: { items: [] } })
    renderBell()
    await waitFor(() => expect(client.get).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: /Updates/ })).toBeNull()
  })

  it('shows the unread count, opens a list linking to the village, and clears the count when closed', async () => {
    const user = userEvent.setup()
    client.get.mockResolvedValue({ data: { items: [item(2, '2026-12-02T10:00:00'), item(1, '2026-12-01T10:00:00')] } })
    renderBell()
    const bell = await screen.findByRole('button', { name: 'Updates, 2 new' })
    await user.click(bell)
    const list = screen.getByRole('dialog', { name: 'Updates' })
    expect(within(list).getByText('note 2').closest('a')).toHaveAttribute('href', '/filing/ict?village=2')
    await user.click(bell)
    expect(await screen.findByRole('button', { name: 'Updates' })).toBeInTheDocument()
    expect(localStorage.getItem('uep.updates.seen.7')).toBe('2026-12-02T10:00:00')
  })
})

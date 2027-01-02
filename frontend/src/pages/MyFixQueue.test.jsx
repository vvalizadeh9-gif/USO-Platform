// The Fix queue of a team (UEP-130): resolve, send on, and its history.
import { fireEvent, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { accessibilityProblems, card, codes, headers, open, posts, press, rows, said, serve, type } from '../test/dtAppApi'

vi.mock('../api/client', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => globalThis.withSeededAccess({ user: { id: 3, role: { name: 'CpgPower' } } }) }))

const api = (await import('../api/client')).default
const MyFixQueue = (await import('./MyFixQueue')).default

const draw = (address = '/my-fix-queue', own) => {
  serve(api, own)
  return open(address, { '/my-fix-queue': <MyFixQueue /> })
}
const button = (name) => screen.getByRole('button', { name })

beforeEach(() => vi.resetAllMocks())

describe('To fix', () => {
  it('lists ten on a page, the most late first, with the words, the file and the journey', async () => {
    await draw()
    expect(headers()).toEqual(['Site', 'Problem', 'Due'])
    expect(rows()).toHaveLength(10)
    expect(codes()[0]).toBe('SITE-70000')
    expect(screen.getByText('1 to 10 of 23')).toBeInTheDocument()
    expect(card('Fix of SITE-70000').getByRole('button', { name: /site-photos.zip/ })).toBeInTheDocument()
    expect(card('Journey of SITE-70000').getByText('این مورد مربوط به برق است')).toBeInTheDocument()
    expect(await accessibilityProblems()).toBe('')
  }, 20000)

  it('opens the site that Home names, on its page', async () => {
    await draw('/my-fix-queue?site=9012')
    expect(card('Fix of SITE-70012').getByRole('heading', { name: 'SITE-70012' })).toBeInTheDocument()
    expect(codes()).toContain('SITE-70012')
  })

  it('resolves one, with or without a comment, and says who confirms it', async () => {
    await draw()
    await press('Resolved')
    await press(card('Fix of SITE-70000').getByRole('button', { name: /^(Mark )?[Rr]esolved/ }))
    expect(posts(api)).toEqual([['/hc/fixes/1/close', { note: '' }]])
    expect(said()).toContain('SITE-70000 resolved. The PM or the coordinator confirms it')
  })

  it('sends one that is not its own to another team, with the reason', async () => {
    await draw()
    await press('Not my area')
    fireEvent.click(screen.getByRole('radio', { name: 'CPG Project' }))
    expect(button('Send')).toBeDisabled()
    type(/^Why/, 'This is the project team')
    await press('Send')
    expect(posts(api)).toEqual([['/hc/fixes/1/pass', { to_category: 'CPG Project', reason: 'This is the project team' }]])
  })

  it('says when nothing waits', async () => {
    await draw('/my-fix-queue', { '/hc/my/fixes': [] })
    expect(screen.getByText('Nothing waits for you')).toBeInTheDocument()
  })
})

describe('History', () => {
  it('keeps what the team resolved and what it sent on', async () => {
    await draw('/my-fix-queue?view=history')
    expect(rows()).toHaveLength(10)
    await press(/^Sent to others/)
    expect(rows()).toHaveLength(5)
    expect(within(rows()[0]).getByText('Sent to Managed Service')).toBeInTheDocument()
  })
})

// The side bar of who starts on Rollout today (UEP-101, UEP-102): pages under the question they answer,
// each with a line of what it shows, and the Monday email at its foot.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { userWithAccess } from '../test/seededAccess'

vi.mock('../api/client', () => ({ default: { get: vi.fn(), put: vi.fn() } }))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('../context/ToastContext', () => ({ useToast: () => toast }))

const api = (await import('../api/client')).default
const { APPS, appsFor } = await import('./appRegistry')
const InsightsSideBar = (await import('./InsightsSideBar')).default
const MondayMail = (await import('./MondayMail')).default
const { groupsOf, withQuestions } = await import('./pageGroups')

const ALL = appsFor(userWithAccess({ role: { name: 'PM' } }))
const plain = ALL.find((app) => app.id === 'insights')
const insights = withQuestions(ALL).find((app) => app.id === 'insights')
const show = (props) => render(<MemoryRouter><InsightsSideBar app={insights} {...props} /></MemoryRouter>)
const bar = () => screen.getByRole('complementary', { name: 'Side bar' })

beforeEach(() => vi.clearAllMocks())

describe('the side bar of Insights', () => {
  it('has every page once, under its question, with what it shows', () => {
    show({ activePage: insights.pages[2], home: 'Rollout today' })
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['How far are we?', 'What is stuck?', 'Who delivers?'])
    expect(insights.pages.map((page) => page.id).sort()).toEqual(plain.pages.map((page) => page.id).sort())
    expect(within(bar()).getAllByRole('link')).toHaveLength(insights.pages.length + 1)
    expect(screen.getByRole('link', { name: 'Status Why villages wait' })).toHaveAttribute('href', '/reports/status')
    expect(screen.getByRole('link', { current: 'page' })).toHaveAccessibleName('Map Every province')
    expect(bar()).toHaveClass('is-told', 'is-full')
  })

  it('does not stretch a few pages over the whole height', () => {
    show({ app: { ...insights, pages: insights.pages.slice(0, 3) } })
    expect(bar()).not.toHaveClass('is-full')
  })

  it('is the plain list for everybody else, in the order of the registry', () => {
    show({ app: plain })
    expect(bar().className).toBe('ik-side')
    expect(within(bar()).getAllByRole('link').slice(1).map((link) => link.textContent)).toEqual(plain.pages.map((page) => page.label))
  })

  it('leaves the other apps as they are', () => {
    expect(withQuestions(APPS).filter((app) => app.id !== 'insights')).toEqual(APPS.filter((app) => app.id !== 'insights'))
  })

  it('makes one group of pages that follow each other under one caption', () => {
    const pages = [{ id: 1, section: 'a' }, { id: 2, section: 'a' }, { id: 3, section: 'b' }]
    expect(groupsOf(pages)).toEqual([{ name: 'a', pages: pages.slice(0, 2) }, { name: 'b', pages: [pages[2]] }])
  })
})

describe('the Monday email', () => {
  const find = () => screen.findByRole('switch', { name: /Monday email/ })

  it('turns on and off', async () => {
    api.get.mockResolvedValue({ data: { subscribed: false } })
    api.put.mockResolvedValueOnce({ data: { subscribed: true } })
    render(<MondayMail />)
    const control = await find()
    expect(control).not.toBeChecked()
    fireEvent.click(control)
    await waitFor(() => expect(control).toBeChecked())
    expect(api.put).toHaveBeenCalledWith('/kpi/rollout/subscription', { subscribed: true })
    expect(control).toHaveTextContent('On, 08:00')
  })

  it('says so when it fails and keeps the old state', async () => {
    api.get.mockResolvedValue({ data: { subscribed: true } })
    api.put.mockRejectedValueOnce({ response: { data: { detail: 'No.' } } })
    render(<MondayMail />)
    fireEvent.click(await find())
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(screen.getByRole('switch')).toBeChecked()
  })

  it('is not there while its state is not known', async () => {
    api.get.mockRejectedValue(new Error('no'))
    const { container } = render(<MondayMail />)
    await waitFor(() => expect(api.get).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })
})

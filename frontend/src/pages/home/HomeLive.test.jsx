// UEP-127: what is alive on Home: the figure on wheels, how fresh the page is,
// and the task that just came in.
import { act, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import HomeLive, { ageText } from './HomeLive'
import RollingNumber from './RollingNumber'
import useHomeNews, { newTasks } from './useHomeNews'

const home = (counts) => ({
  groups: Object.entries(counts).map(([key, tickets]) => ({
    key,
    tickets: Object.entries(tickets).map(([queue_key, count]) => ({ queue_key, count, holder: queue_key.startsWith('with') ? 'others' : 'self' })),
  })),
})

afterEach(() => vi.useRealTimers())

describe('newTasks', () => {
  const before = home({ drive_test: { dt_assign: 4, with_contractors: 9 }, plans: { plans_approve: 1 } })

  it.each([
    ['one more in a queue', { drive_test: { dt_assign: 5, with_contractors: 9 }, plans: { plans_approve: 1 } }, '1 new task, Drive test', ['drive_test']],
    ['a queue that was not there', { drive_test: { dt_assign: 4, hc_review: 2 } }, '2 new tasks, Drive test', ['drive_test']],
    ['more in two apps', { drive_test: { dt_assign: 5 }, plans: { plans_approve: 2 } }, '2 new tasks', ['drive_test', 'plans']],
  ])('%s', (_, after, text, groups) => {
    expect(newTasks(before, home(after))).toEqual({ text, groups })
  })

  it('is silent on the first read, on less work, and on what others hold', () => {
    expect(newTasks(null, before)).toBeNull()
    expect(newTasks(before, home({ drive_test: { dt_assign: 3, with_contractors: 20 } }))).toBeNull()
  })
})

it('keeps the news for five seconds', () => {
  vi.useFakeTimers()
  const { result, rerender } = renderHook(({ data }) => useHomeNews(data), { initialProps: { data: home({ plans: { plans_approve: 1 } }) } })
  expect(result.current).toBeNull()
  rerender({ data: home({ plans: { plans_approve: 2 } }) })
  expect(result.current.text).toBe('1 new task, Monthly plan')
  act(() => vi.advanceTimersByTime(5000))
  expect(result.current).toBeNull()
})

describe('the live label', () => {
  it.each([
    [0, 'Live, updated just now'], [29000, 'Live, updated 20 s ago'], [70000, 'Live, updated 1 min ago'],
    [180000, 'Updated 3 min ago'], // the reads fail: it no longer says it is live
  ])('%i ms', (ms, text) => expect(ageText(ms)).toBe(text))

  it('says a new task aloud, and the age only to the eye', () => {
    const { rerender } = render(<HomeLive readAt={Date.now()} news={null} />)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    rerender(<HomeLive readAt={Date.now()} news={{ text: '1 new task, Drive test' }} />)
    expect(screen.getByRole('status')).toHaveTextContent('1 new task, Drive test')
  })
})

it('a rolling figure is one text, and its wheels stand on its digits', () => {
  const at = (c) => [...c.querySelectorAll('.uh-wheel > span')].map((w) => w.style.transform)
  const { container, rerender } = render(<RollingNumber value={1145} testId="n" />)
  expect(container).toHaveTextContent(/^1,145$/)
  expect(at(container)).toEqual(['translateY(-10%)', 'translateY(-10%)', 'translateY(-40%)', 'translateY(-50%)'])
  rerender(<RollingNumber value={1146} testId="n" />)
  expect(screen.getByTestId('n')).toHaveTextContent('1,146')
  expect(at(container)[3]).toBe('translateY(-60%)')
})

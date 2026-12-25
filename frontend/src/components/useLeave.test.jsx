import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { reducedMotion } from '../lib/motionPreference'
import { useLeave } from './useLeave'

vi.mock('../lib/motionPreference', () => ({ reducedMotion: vi.fn(() => false) }))

beforeEach(() => vi.useFakeTimers())
afterEach(() => { vi.useRealTimers(); vi.mocked(reducedMotion).mockReturnValue(false) })

it('closes once, after the panel has slid out', () => {
  const onClose = vi.fn()
  const { result } = renderHook(() => useLeave(onClose))
  act(() => result.current.close())
  act(() => result.current.close())
  expect(result.current.leaving).toBe(true)
  expect(onClose).not.toHaveBeenCalled()
  act(() => { vi.advanceTimersByTime(200) })
  expect(onClose).toHaveBeenCalledTimes(1)
})

it('closes at once for a person who asked for less motion', () => {
  vi.mocked(reducedMotion).mockReturnValue(true)
  const onClose = vi.fn()
  const { result } = renderHook(() => useLeave(onClose))
  act(() => result.current.close())
  expect(onClose).toHaveBeenCalledTimes(1)
})

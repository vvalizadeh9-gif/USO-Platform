import { describe, expect, it, vi } from 'vitest'
import { DATA_CHANGED_EVENT } from './dataChanged'
import { clearReadCache, forget, keeper, peek } from './readMemory'

describe('readMemory', () => {
  it('gives back the last answer for the same read only', () => {
    keeper('/a', { year: 1405 })({ n: 1 })
    expect(peek('/a', { year: 1405 })).toEqual({ n: 1 })
    expect(peek('/a', { year: 1404 })).toBeUndefined()
  })

  it('forgets everything when this tab writes something', () => {
    keeper('/a')(1)
    window.dispatchEvent(new Event(DATA_CHANGED_EVENT))
    expect(peek('/a')).toBeUndefined()
  })

  it('does not keep an answer asked for before it was emptied', () => {
    const keep = keeper('/a')
    clearReadCache()
    keep(1)
    expect(peek('/a')).toBeUndefined()
  })

  it('drops one read, and does not show old figures', () => {
    vi.useFakeTimers()
    keeper('/a')(1)
    keeper('/b')(2)
    forget('/a')
    expect(peek('/a')).toBeUndefined()
    vi.advanceTimersByTime(31 * 60 * 1000)
    expect(peek('/b')).toBeUndefined()
    vi.useRealTimers()
  })
})

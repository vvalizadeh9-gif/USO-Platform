import { afterEach, describe, expect, it } from 'vitest'
import { boxOf, pointOf, windowSize } from './pageZoom'

const element = { getBoundingClientRect: () => ({ left: 90, right: 180, top: 45, bottom: 90, width: 90, height: 45 }) }
const setZoom = (value) => Object.defineProperty(document.documentElement, 'currentCSSZoom', { value, configurable: true })

describe('places on a page drawn at 90%', () => {
  afterEach(() => { delete document.documentElement.currentCSSZoom })

  it('are told in the pixels a style uses', () => {
    setZoom(0.9)
    expect(boxOf(element)).toEqual({ left: 100, right: 200, top: 50, bottom: 100, width: 100, height: 50 })
    expect(pointOf({ clientX: 9, clientY: 18 })).toEqual({ x: 10, y: 20 })
    expect(windowSize().width).toBeCloseTo(window.innerWidth / 0.9)
  })

  it('stay as they are at full size, and in a browser that does not tell its zoom', () => {
    expect(boxOf(element).left).toBe(90)
    setZoom(1)
    expect(pointOf({ clientX: 9, clientY: 18 })).toEqual({ x: 9, y: 18 })
  })
})

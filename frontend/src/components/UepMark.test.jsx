import { readFileSync } from 'node:fs'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import UepMark from './UepMark'

const lines = (root) => [...root.querySelectorAll('path')].map((p) => p.getAttribute('d'))

describe('UepMark', () => {
  it('is decorative, and two on one page do not share colours', () => {
    const { container } = render(<><UepMark size={40} /><UepMark size={40} ink /></>)
    for (const svg of container.querySelectorAll('svg')) {
      expect(svg).toHaveAttribute('aria-hidden', 'true')
      expect(svg).toHaveAttribute('focusable', 'false')
    }
    const ids = [...container.querySelectorAll('[id]')].map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
    const used = [...container.innerHTML.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1])
    expect(used.filter((name) => !ids.includes(name))).toEqual([])
  })

  it('has no tile behind it', () => {
    const { container } = render(<><UepMark size={40} /><UepMark size={22} ink /></>)
    expect(container.querySelector('rect')).toBeNull()
  })

  it('draws two waves, and one in small sizes', () => {
    const { container } = render(<UepMark size={40} animated />)
    expect(container.querySelectorAll('.uep-mark-arc')).toHaveLength(2)
    const small = render(<UepMark size={22} animated />).container
    expect(small.querySelectorAll('.uep-mark-arc')).toHaveLength(1)
  })

  it('is the drawing in the browser tab', () => {
    const file = document.createElement('div')
    file.innerHTML = readFileSync('src/assets/uep-mark.svg', 'utf8')
    expect(lines(file)).toEqual(lines(render(<UepMark size={22} />).container))
  })
})

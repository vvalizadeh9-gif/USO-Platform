import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import Icon from './Icon'
import { ICONS, glyphFor } from './icons'
import { GLYPHS } from './insights-kit/glyphs'
import { PAGE_ICONS } from './art/pageIcons'

// The purposes in docs/design-system.md, each drawn by Icon.
const SPEC_MAPPING = [
  'home', 'task', 'cell-tower', 'certificate--check', 'calendar', 'chart--column',
  'data--base', 'settings', 'switcher', 'search', 'notification', 'chevron--down',
  'chevron--right', 'arrow--left', 'user', 'password', 'login', 'view', 'view--off',
]

describe('Icon', () => {
  it.each(SPEC_MAPPING)('draws %s', (name) => {
    const { container } = render(<Icon name={name} />)
    expect(container.querySelector('svg > path, svg > g > g > path').getAttribute('d')).toMatch(/^M[\d.]/)
  })

  it('is the same line set as the framed pages: one drawing per meaning', () => {
    for (const [name, path] of Object.entries(GLYPHS)) expect(ICONS[name]).toBe(path)
    expect(glyphFor('recently-viewed')).toBe(GLYPHS.history)
    expect(glyphFor('user--follow')).toBe(GLYPHS.assign)
  })

  it('draws at the requested size, in currentColor', () => {
    const { container } = render(<Icon name="login" size={18} />)
    const svg = container.querySelector('svg')
    expect(svg).toHaveAttribute('width', '18')
    expect(svg).toHaveAttribute('fill', 'currentColor')
    expect(svg.querySelectorAll('path').length).toBeGreaterThan(0)
  })

  it('is hidden from assistive technology unless labelled', () => {
    const { container, rerender } = render(<Icon name="user" />)
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    rerender(<Icon name="user" label="Account" />)
    expect(container.querySelector('svg')).toHaveAttribute('aria-label', 'Account')
    expect(container.querySelector('svg')).toHaveAttribute('role', 'img')
  })

  it.each(Object.keys(PAGE_ICONS))('draws UEP\'s own %s, in currentColor', (name) => {
    const { container } = render(<Icon name={name} size={20} />)
    expect(container.querySelector('svg')).toHaveAttribute('viewBox', '0 0 32 32')
    expect(container.querySelector('svg > g > g')).toHaveAttribute('stroke', 'currentColor')
    // Two of the same icon on one page do not share a cut-out.
    const twice = render(<><Icon name={name} /><Icon name={name} /></>).container
    const ids = [...twice.querySelectorAll('[id]')].map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
    const used = [...twice.innerHTML.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1])
    expect(used.filter((id) => !ids.includes(id))).toEqual([])
  })

  it('refuses an icon outside the set', () => {
    expect(() => glyphFor('not-an-icon')).toThrow(/Unknown icon/)
  })
})

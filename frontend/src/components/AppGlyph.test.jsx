import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { APPS, HOME_APP } from '../shell/appRegistry'
import { AppDrawing } from './AppGlyph'

describe('AppDrawing', () => {
  it.each([HOME_APP, ...APPS].map((app) => app.id))('draws %s in its own colours', (id) => {
    const { container } = render(<><AppDrawing id={id} /><AppDrawing id={id} /></>)
    expect(container.querySelectorAll(`[data-art="${id}"]`)).toHaveLength(2)
    const ids = [...container.querySelectorAll('[id]')].map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
    const used = [...container.innerHTML.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1])
    expect(used.filter((name) => !ids.includes(name))).toEqual([])
  })

  it('draws nothing for something that is not an app', () => {
    const { container } = render(<AppDrawing id="not-an-app" />)
    expect(container).toBeEmptyDOMElement()
  })
})

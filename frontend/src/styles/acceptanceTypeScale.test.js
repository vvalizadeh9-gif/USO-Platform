// UEP-82: the work pages of the design system write nothing below 12px (the
// compact size), and take every colour from a token.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// Vitest runs from frontend/.
const read = (name) => readFileSync(resolve(process.cwd(), 'src/styles', name), 'utf-8')

describe.each(['acceptance.css', 'work-kit.css', 'letter-files.css'])('%s', (sheet) => {
  const css = read(sheet)

  it('writes nothing below 12px', () => {
    const sizes = [...css.matchAll(/font(?:-size)?:[^;]*?\b(\d+)px/g)].map(([, size]) => Number(size))
    expect(sizes.length).toBeGreaterThan(0)
    expect(sizes.filter((size) => size < 12)).toEqual([])
  })

  it('takes every colour from a token', () => {
    expect(css.match(/#[0-9a-f]{3,8}\b/gi)).toBeNull()
  })
})

// UEP-32 §6: one type scale on Filing and validation. Every font-size in
// filing.css and validation.css resolves, through uep-tokens.css, to
// 12/13/14/16/18/20/24, and neither file writes a colour of its own.
// (Vitest serves CSS imports empty, so the files are read and resolved here.)
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const SCALE = new Set([12, 13, 14, 16, 18, 20, 24])
const tokens = readFileSync('src/styles/uep-tokens.css', 'utf8')

function resolve(value, depth = 0) {
  const v = value.trim()
  const ref = /^var\((--[a-z0-9-]+)\)$/.exec(v)
  if (!ref || depth > 5) return v
  const def = new RegExp(`${ref[1]}:\\s*([^;]+);`).exec(tokens)
  return def ? resolve(def[1], depth + 1) : v
}

describe.each(['filing.css', 'validation.css'])('%s', (file) => {
  const css = readFileSync(`src/styles/${file}`, 'utf8')

  it('uses only 12, 13, 14, 16, 18, 20 and 24px', () => {
    const sizes = [...css.matchAll(/font-size:\s*([^;}]+)/g)].map((m) => [m[1].trim(), resolve(m[1])])
    expect(sizes.length).toBeGreaterThan(20)
    const off = sizes.filter(([, px]) => !SCALE.has(Number.parseFloat(px)) || !px.endsWith('px'))
    expect(off).toEqual([])
  })

  it('writes no inline hex colour', () => {
    expect(css.match(/#[0-9a-fA-F]{3,8}\b/g) || []).toEqual([])
  })
})

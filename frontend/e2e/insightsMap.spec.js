// Insights > Map (UEP-77): every layer fits one screen from 1280x720 to
// 2560x1440 with no label touching another, works by keyboard alone, is still
// under reduced motion, carries no accessibility violation, and saves both of
// its files. Set SCREENSHOTS=<dir> to capture.
import { readFile } from 'node:fs/promises'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { rankedMap } from './insightsFixtures.js'
import { signIn } from './mockApi.js'

const MAP = '/reports/map'
const FARS = encodeURIComponent('فارس')
const KOHGILUYEH = encodeURIComponent('کهگیلویه و بویراحمد')
const LAYERS = ['onair', 'dt', 'ict', 'cra', 'both']
const MEASURES = ['done_pct', 'pending_pct', 'done_qty', 'pending_qty']
const SCREENS = [[1280, 720], [1366, 768], [1536, 864], [1920, 1080], [2560, 1440]]
const RM = { id: 4, username: 'rm', full_name: 'Omid Torabi', role: { name: 'RegionalManager' }, must_change_password: false }

async function open(page, search = '', { errors = [], user, map } = {}) {
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(e.message))
  await signIn(page, user)
  if (map) await page.route('**/api/v1/gaps/map', (route) => route.fulfill({ json: map }))
  await page.goto(`${MAP}${search}`)
  await settled(page)
}
async function settled(page) {
  await expect(page.getByTestId('map-page')).toBeVisible()
  await page.waitForLoadState('networkidle')
  await expect(page.locator('.ik-page')).not.toHaveClass(/is-entering/)
}

const shot = (page, name) => process.env.SCREENSHOTS && page.screenshot({ path: `${process.env.SCREENSHOTS}/map-${name}.png` })

/** The page does not scroll, and nothing reaches past the card it is in. The
 * rows of the list are the one thing that scrolls. */
async function fits(page) {
  const { scrolls, past } = await page.evaluate(() => {
    const over = (el) => el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth
    const table = document.querySelector('.im-table')
    const outside = [...document.querySelectorAll('.ik-card, .ik-head')].flatMap((card) => {
      const box = card.getBoundingClientRect()
      return [...card.querySelectorAll('button, h1, h2, p, b, text, span:not(.sr-only)')]
        .filter((el) => !el.closest('.im-table tbody') && el.getClientRects().length)
        .filter((el) => { const r = el.getBoundingClientRect(); return r.right > box.right + 1 || r.left < box.left - 1 || r.bottom > box.bottom + 1 })
        .map((el) => el.textContent.trim())
    })
    return {
      scrolls: [
        ...[document.scrollingElement, document.querySelector('.ik-stage')].filter(over).map((el) => el.className || el.tagName),
        ...(table.scrollWidth > table.clientWidth ? ['the list, sideways'] : []),
      ],
      past: outside,
    }
  })
  expect(scrolls).toEqual([])
  expect(past).toEqual([])
}

/** Pairs of labels, or a label and the colour scale, that touch. */
const touching = (page) => page.evaluate(() => {
  const boxes = [
    // Line by line: a name can be wider than the number under it.
    ...[...document.querySelectorAll('.im-names tspan, .im-names .is-sea')].map((el) => ({ of: el.closest('text'), says: el.textContent, r: el.getBoundingClientRect() })),
    ...[...document.querySelectorAll('.im-scale button, .im-scale p')].map((el) => ({ of: document.querySelector('.im-scale'), says: el.textContent, r: el.getBoundingClientRect() })),
  ]
  // The font's own box is taller than its letters.
  const spare = 2
  return boxes.flatMap((a, i) => boxes.slice(i + 1)
    .filter((b) => a.of !== b.of && a.r.left < b.r.right && b.r.left < a.r.right && a.r.top + spare < b.r.bottom - spare && b.r.top + spare < a.r.bottom - spare)
    .map((b) => `${a.says} / ${b.says}`))
})

const violations = async (page) => {
  const { violations: found } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  return found.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)
}

for (const [width, height] of SCREENS) {
  test.describe(`Map ${width}×${height}`, () => {
    test.use({ viewport: { width, height } })

    for (const layer of LAYERS) {
      test(`${layer} fits one screen in every measure, no label touching another`, async ({ page }) => {
        const errors = []
        await open(page, `?tab=${layer}`, { errors })
        for (const measure of MEASURES) {
          const [state, form] = measure.split('_')
          await page.getByRole('group', { name: 'Show', exact: true }).getByRole('button', { name: state === 'done' ? 'Done' : 'Pending' }).click()
          await page.getByRole('group', { name: 'Show as' }).getByRole('button', { name: form === 'pct' ? '%' : 'Qty' }).click()
          await fits(page)
          expect(await touching(page), measure).toEqual([])
          await shot(page, `${layer}-${measure}-${width}`)
        }
        expect(errors).toEqual([])
      })
    }

    test('a chosen place with a long name fits too', async ({ page }) => {
      await open(page, `?tab=ict&province=${KOHGILUYEH}`)
      await expect(page.getByRole('heading', { name: 'Kohgiluyeh & Boyer-Ahmad' })).toBeVisible()
      await fits(page)
      expect(await touching(page)).toEqual([])
      await shot(page, `chosen-${width}`)
    })
  })
}

test.describe('Map behaviour', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('is worked by the arrow keys, Enter and Esc', async ({ page }) => {
    await open(page)
    await page.locator('[data-shape][tabindex="0"]').focus()
    const first = await page.evaluate(() => document.activeElement.dataset.shape)
    for (const key of ['ArrowRight', 'ArrowDown', 'ArrowLeft']) await page.keyboard.press(key)
    const now = await page.evaluate(() => document.activeElement.dataset.shape)
    expect(now).not.toBe(first)
    await page.keyboard.press('Enter')
    await expect(page.locator(`[data-shape="${now}"]`)).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.im-ring.is-on')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-shape][aria-pressed="true"]')).toHaveCount(0)
  })

  test('the pointer names a place, and a click on the empty ground lets it go', async ({ page }) => {
    await open(page)
    await page.locator('[data-shape="یزد"]').hover()
    await expect(page.locator('.ik-tip')).toContainText('Yazd')
    await page.locator('[data-shape="یزد"]').click()
    await expect(page.getByRole('heading', { name: 'Yazd' })).toBeVisible()
    await page.getByTestId('map-dt').click({ position: { x: 660, y: 30 } })
    await expect(page.getByRole('heading', { name: 'Whole country' })).toBeVisible()
  })

  test('a chosen place comes into view in the list, whose titles and total stay', async ({ page }) => {
    await open(page, '?tab=ict')
    const last = page.locator('.im-table tbody tr').last()
    await expect(last).not.toBeInViewport()
    const name = await last.getByRole('button').textContent()
    await page.goto(`${MAP}?tab=ict&province=${encodeURIComponent('قم')}`)
    await settled(page)
    expect(name).toBe('Qom')
    await expect(page.locator('.im-table tr.is-on')).toBeInViewport()
    await expect(page.getByRole('columnheader', { name: 'Share' })).toBeInViewport()
    await expect(page.getByRole('rowheader', { name: 'National' })).toBeInViewport()
  })

  test('the search finds a province and opens it on the map', async ({ page }) => {
    await open(page, '?tab=cra')
    await page.getByRole('combobox').fill('Fars')
    await page.getByRole('option', { name: /^Fars/ }).first().click()
    await expect(page.getByRole('heading', { name: 'Fars' })).toBeVisible()
    await expect(page.locator('[data-shape]')).toHaveCount(31)
  })

  test('old links open what they always did', async ({ page }) => {
    await open(page, `?tab=both&measure=pending_qty&province=${FARS}`)
    await expect(page.getByRole('heading', { name: 'Not accepted yet' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Qty' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('heading', { name: 'Fars' })).toBeVisible()
  })

  test('the arrow opens the villages behind the layer, and their file', async ({ page }) => {
    await open(page, '?tab=cra&region=South')
    await page.getByRole('button', { name: 'CRA pending, South: show details' }).click()
    const details = page.getByRole('dialog', { name: 'CRA pending, South' })
    await expect(details.getByText('By reason')).toBeVisible()
    await shot(page, 'details')
    const saved = page.waitForEvent('download')
    await details.getByRole('button', { name: 'Export' }).click()
    expect((await saved).suggestedFilename()).toMatch(/^UEP-Map-CRA-pending-South-\d{4}-\d{2}-\d{2}\.xlsx$/)
    await page.keyboard.press('Escape')
    await expect(details).toHaveCount(0)
    // Esc closed the details only.
    await expect(page.getByRole('heading', { name: 'South', exact: true })).toBeVisible()
  })

  test('saves the workbook, and the PDF as one A4 page', async ({ page }) => {
    await open(page, `?tab=ict&province=${FARS}`)
    const save = async (name) => {
      await page.getByRole('button', { name: 'Export' }).click()
      const arrived = page.waitForEvent('download')
      await page.getByRole('menuitem', { name }).click()
      const file = await arrived
      return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) }
    }
    const asked = page.waitForRequest((r) => r.url().includes('/gaps/map/export.xlsx'))
    const excel = await save(/^Excel/)
    expect(new URL((await asked).url()).searchParams.get('province')).toBe('فارس')
    expect(excel.name).toMatch(/\.xlsx$/)
    expect(excel.bytes.subarray(0, 2).toString()).toBe('PK')

    const pdf = await save(/^PDF/)
    expect(pdf.name).toMatch(/^UEP-Map-ICT-approved-Fars-\d{4}-\d{2}-\d{2}\.pdf$/)
    const text = pdf.bytes.toString('latin1')
    expect(text.match(/\/Type\s*\/Page\b/g)).toHaveLength(1)
    expect(text).toMatch(/\/MediaBox\s*\[0 0 841\.\d+ 595\.\d+\]/)
  })

  test('has no accessibility violation, on any layer, with a place, a menu and the details', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page)
    for (const search of ['?tab=onair', '?tab=dt&measure=pending_pct', '?tab=cra', `?tab=ict&province=${FARS}`]) {
      await page.goto(`${MAP}${search}`)
      await settled(page)
      expect(await violations(page), search).toEqual([])
    }
    await page.getByRole('button', { name: 'Export' }).click()
    expect(await violations(page)).toEqual([])
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: /show details$/ }).click()
    await expect(page.getByText('By contractor')).toBeVisible()
    expect(await violations(page)).toEqual([])
  })

  test('nothing moves under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await signIn(page)
    await page.goto(MAP)
    await expect(page.getByTestId('map-page')).toBeVisible()
    await page.getByRole('button', { name: 'ICT', exact: true }).click()
    const moving = await page.evaluate(() => document.getAnimations()
      .filter((a) => a.playState === 'running' && a.effect?.target?.closest('.ik-page')).length)
    expect(moving).toBe(0)
  })

  test('a limited account sees its own area, and no national figure', async ({ page }) => {
    const map = rankedMap()
    await open(page, '?tab=ict', {
      user: RM, map: { ...map, scoped: true, provinces: map.provinces.filter((p) => p.region === 'South'), regions: map.regions.filter((r) => r.name === 'South') },
    })
    await expect(page.locator('[data-shape]')).toHaveCount(3)
    await expect(page.getByRole('rowheader', { name: 'Your area' })).toBeVisible()
    await expect(page.locator('.ik-stage')).not.toContainText(/national|whole country/i)
    await fits(page)
    expect(await violations(page)).toEqual([])
    await shot(page, 'limited')
  })

  test('stacks on a phone without scrolling sideways', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page)
    const wide = await page.evaluate(() => [document.scrollingElement, document.querySelector('.ik-stage')].map((el) => el.scrollWidth - el.clientWidth))
    expect(wide).toEqual([0, 0])
    await shot(page, 'phone')
  })
})

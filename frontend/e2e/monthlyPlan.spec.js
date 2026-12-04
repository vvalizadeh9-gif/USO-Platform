// The Monthly Plan staff page (UEP-18): each of its three pages fits one screen
// at 1440x900 and at 1366x768 without the page scrolling (the lists, bands and
// tables scroll inside themselves), carries no serious axe violation, and a
// decision changes the number, asks for a comment and keeps the focus ring.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { CONTRACTOR } from './fixtures.js'
import { signIn } from './mockApi.js'
import { ALL, pipMy } from './planFixtures.js'

const TABS = [
  { name: 'Plans', path: '/monthly-plan', ready: (page) => page.getByRole('group', { name: 'Needs your decision' }) },
  { name: 'History', path: '/monthly-plan?tab=history', ready: (page) => page.getByRole('group', { name: 'Worst first' }) },
  { name: 'Internal PIP', path: '/monthly-plan?tab=internal', ready: (page) => page.getByText('MTN Internal PIP').first() },
]

async function open(page, tab) {
  await signIn(page)
  await page.goto(tab.path)
  // The first visit compiles the page on the dev server.
  await expect(tab.ready(page).first()).toBeVisible({ timeout: 20000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(300)
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1366, height: 768 },
]) {
  test.describe(`Monthly Plan ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport })

    for (const tab of TABS) {
      test(`${tab.name} does not scroll the page`, async ({ page }) => {
        await open(page, tab)
        const doc = await page.evaluate(() => ({
          sh: document.scrollingElement.scrollHeight,
          sw: document.scrollingElement.scrollWidth,
          ih: window.innerHeight,
          iw: window.innerWidth,
        }))
        expect(doc.sh).toBeLessThanOrEqual(doc.ih)
        expect(doc.sw).toBeLessThanOrEqual(doc.iw)
        const [sh, ch] = await page.locator('.page-body').evaluate((el) => [el.scrollHeight, el.clientHeight])
        expect(sh).toBeLessThanOrEqual(ch)

        if (process.env.SCREENSHOTS) {
          await page.screenshot({
            path: `${process.env.SCREENSHOTS}/mp-${tab.name.replace(/\W+/g, '-')}-${viewport.width}.png`,
          })
        }
      })
    }
  })
}

test.describe('Monthly Plan behaviour', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('Plans lists every waiting contractor, and a changed number asks for a comment', async ({ page }) => {
    await open(page, TABS[0])
    await expect(page.getByRole('group', { name: 'Needs your decision' }).getByRole('button')).toHaveCount(7)
    await expect(page.getByLabel('Comment')).toHaveCount(0)

    const dt = page.getByRole('region', { name: 'DT delivery' }).last()
    await dt.getByRole('button', { name: 'Increase' }).click()
    await expect(dt.getByLabel(/Comment/)).toBeVisible()
    await expect(dt.getByRole('button', { name: /^Increase to \d+$/ })).toBeDisabled()
    await dt.getByLabel(/Comment/).fill('Capacity allows more')
    await expect(dt.getByRole('button', { name: /^Increase to \d+$/ })).toBeEnabled()
    await dt.getByRole('button', { name: 'Decrease' }).click()
    await expect(dt.getByLabel(/Comment/)).toHaveCount(0)
  })

  test('the stepper buttons show the focus ring from the keyboard', async ({ page }) => {
    await open(page, TABS[0])
    const plus = page.getByRole('region', { name: 'DT delivery' }).last().getByRole('button', { name: 'Increase' })
    await plus.focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(plus).toBeFocused()
    const outline = await plus.evaluate((el) => getComputedStyle(el).outlineStyle)
    expect(outline).not.toBe('none')
  })

  for (const tab of TABS) {
    test(`${tab.name} has no serious axe violations`, async ({ page }) => {
      await open(page, tab)
      const { violations } = await new AxeBuilder({ page })
        .include('.mp-page')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze()
      const serious = violations.filter((v) => ['serious', 'critical'].includes(v.impact))
      expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([])
    })
  }
})

// UEP-39: the contractor's own page, one screen with every status on it.
const STATUSES = {
  mixed: undefined,
  empty: ALL({ status: null, committed_count: null }),
  returned: ALL({
    status: 'Returned', committed_count: 60, returned_by: 'Ali Karimi',
    return_comment: 'در ماه گذشته تعداد کمی تحویل شد؛ لطفاً عددی نزدیک‌تر به ۳۰ ارسال کنید و دلیل آن را بنویسید.',
  }),
  approved: ALL({ status: 'Approved', committed_count: 40, asked_count: 55, decision_comment: 'Too high for the sites held' }),
}

async function openOwn(page, plans) {
  await signIn(page, CONTRACTOR)
  if (plans) {
    await page.route('**/api/v1/pip/my?*', (route) => route.fulfill({ json: pipMy(route.request().url(), plans) }))
  }
  await page.goto('/monthly-plan?year=1405&month=10')
  await expect(page.getByRole('heading', { name: /^Your plan for/ })).toBeVisible({ timeout: 20000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(300)
}

const ownAxe = async (page) => {
  await page.waitForTimeout(400)
  const { violations } = await new AxeBuilder({ page }).include('.cp-page').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)
}

for (const [width, height] of [[1440, 900], [1366, 768]]) {
  for (const [name, plans] of Object.entries(STATUSES)) {
    test(`the contractor page (${name}) fits ${width}×${height} with no axe violations`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await openOwn(page, plans)
      const fits = await page.evaluate(() => {
        const over = (el) => [el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth]
        return {
          page: [document.scrollingElement.scrollHeight - innerHeight, document.scrollingElement.scrollWidth - innerWidth],
          inner: ['.page-body', '.cp-cards', '.cp-standing'].map((q) => over(document.querySelector(q))),
          plot: document.querySelector('.cp-plot').clientHeight,
        }
      })
      if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/cp-${name}-${width}.png` })
      for (const px of [...fits.page, ...fits.inner.flat()]) expect(px).toBeLessThanOrEqual(1)
      expect(fits.plot).toBeGreaterThan(80)
      expect(await ownAxe(page)).toEqual([])
    })
  }
}

test('the contractor page: the switch, the month list, the revision panel and history', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await openOwn(page)
  await page.getByRole('button', { name: 'CRA', exact: true }).click()
  await expect(page.getByText('12 of 97 villages CRA approved this month · 3 behind pace')).toBeVisible()
  // The readout sits above the plot, so it never covers a bar.
  const last = page.locator('.cp-col-hit').last()
  await last.hover()
  const tip = await page.locator('.cp-tip').boundingBox()
  const plot = await page.locator('.cp-plot').first().boundingBox()
  expect(tip.y + tip.height).toBeLessThanOrEqual(plot.y)
  if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/cp-tip.png` })

  await page.getByRole('button', { name: /choose a month/ }).click()
  await expect(page.getByRole('dialog', { name: 'Choose a month' })).toBeVisible()
  if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/cp-months.png` })
  expect(await ownAxe(page)).toEqual([])
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Ask the PM to change the آذر plan' }).click()
  const ask = page.getByRole('button', { name: 'Request revision' })
  await expect(ask).toHaveCount(4)
  await ask.first().click()
  await expect(page.getByRole('button', { name: 'Send to PM' })).toBeVisible()
  await page.waitForTimeout(400)
  if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/cp-revision.png` })
  await page.getByRole('button', { name: 'Close', exact: true }).last().click()
  await page.getByRole('button', { name: 'Drive tests history' }).click()
  await expect(page.getByText('Revision history')).toBeVisible()
  await page.waitForTimeout(400)
  if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/cp-history.png` })
})

test('the contractor page stacks and scrolls under 1100px', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await openOwn(page)
  const [plan, standing] = await page.locator('.cp-panel').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top))
  expect(standing).toBeGreaterThan(plan + 200)
  expect(await page.evaluate(() => document.scrollingElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/cp-1024.png` })
})

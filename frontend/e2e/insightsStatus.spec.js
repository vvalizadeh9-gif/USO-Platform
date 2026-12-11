// Insights › Status (UEP-48): Why not done, Who holds it and Against national
// at 1440x900 and 1366x768 with the page never scrolling (lists and the table
// scroll inside their cards), no serious axe violation, and the side panel's
// drill: a row adds a filter, a chip removes it, Esc closes it.
//   SCREENSHOTS=<dir> npx playwright test e2e/insightsStatus.spec.js
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import * as F from './fixtures.js'
import { signIn } from './mockApi.js'
import { coordinatorLenses } from './statusFixtures.js'

const COORDINATOR = { id: 3, username: 'coord', full_name: 'Sara Karimi', role: { name: 'Coordinator' }, must_change_password: false }

const CASES = [
  { name: 'pm-why', user: F.PM, path: '/reports/status', ready: 'Drive test not done' },
  { name: 'pm-holders', user: F.PM, path: '/reports/status?tab=holders', ready: 'What is left, by province' },
  { name: 'pm-national', user: F.PM, path: '/reports/status?tab=national', ready: 'Ranked against national' },
  { name: 'coordinator', user: COORDINATOR, path: '/reports/status', lenses: coordinatorLenses, ready: 'Drive test not done' },
  { name: 'contractor', user: F.CONTRACTOR, path: '/reports/status', ready: 'Drive test not done' },
]

async function open(page, c) {
  await signIn(page, c.user)
  if (c.lenses) {
    await page.route('**/api/v1/kpi/lenses', (route) => route.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify(c.lenses),
    }))
  }
  await page.goto(c.path)
  await expect(page.getByText(c.ready).first()).toBeVisible({ timeout: 20000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(900)
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }]) {
  test.describe(`Status ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport })

    for (const c of CASES) {
      test(`${c.name} does not scroll the page`, async ({ page }) => {
        await open(page, c)
        const doc = await page.evaluate(() => ({
          sh: document.scrollingElement.scrollHeight, sw: document.scrollingElement.scrollWidth,
          ih: window.innerHeight, iw: window.innerWidth,
        }))
        expect(doc.sh).toBeLessThanOrEqual(doc.ih)
        expect(doc.sw).toBeLessThanOrEqual(doc.iw)
        if (process.env.SCREENSHOTS && viewport.width === 1440) {
          await page.screenshot({ path: `${process.env.SCREENSHOTS}/status-${c.name}-1440.png` })
        }
      })

      test(`${c.name} has no serious axe violation`, async ({ page }) => {
        await open(page, c)
        const { violations } = await new AxeBuilder({ page })
          .include('.ins')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze()
        const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
        expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
      })
    }

    test('Why not done keeps its three boxes on screen', async ({ page }) => {
      await open(page, CASES[0])
      const boxes = await page.locator('.ins-cols > .ins-card').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().bottom))
      expect(boxes).toHaveLength(3)
      for (const bottom of boxes) expect(bottom).toBeLessThanOrEqual(viewport.height)
    })
  })
}

test.describe('Status behaviour', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('a reason opens the panel; a row adds a filter, a chip removes it, Esc closes it', async ({ page }) => {
    await open(page, CASES[0])
    await page.getByRole('button', { name: /^With contractor/ }).click()
    const panel = page.getByRole('dialog', { name: 'Who holds it, and for how long' })
    await expect(panel).toBeVisible()
    await expect(panel.getByText('By contractor')).toBeVisible()
    await panel.getByRole('button', { name: /^RP-Alpha/ }).click()
    await expect(panel.getByRole('button', { name: 'Remove RP-Alpha' })).toBeVisible()
    await panel.getByRole('button', { name: 'Remove RP-Alpha' }).click()
    await expect(panel.getByRole('button', { name: 'Remove RP-Alpha' })).toHaveCount(0)
    if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/status-panel-1440.png` })
    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
  })

  test('a province opens into its contractors, and the tab survives a reload', async ({ page }) => {
    await open(page, CASES[1])
    await page.getByRole('button', { name: "Open Tehran's contractors" }).click()
    await expect(page.locator('tr.ins-sub').first()).toBeVisible()
    await page.reload()
    await expect(page.getByRole('link', { name: 'Who holds it' })).toHaveAttribute('aria-current', 'page')
  })
})

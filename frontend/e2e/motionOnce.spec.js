// What a person already reads never arrives a second time (UEP-97): the page
// drops its `is-entering` class when the entrance is over, and a rule that
// starts to match only then would play the entrance again.
import { expect, test } from '@playwright/test'
import { DtRoundServer } from './dtRoundServer.js'
import { CONTRACTOR, PM } from './fixtures.js'
import { signIn } from './mockApi.js'
import { pipBoard } from './pipServer.js'
import { staffLenses } from './statusFixtures.js'

const PAGES = [
  ['Status', PM, '/reports/status', (page) => page.route('**/api/v1/kpi/lenses', (route) => route.fulfill({ json: staffLenses }))],
  ['Health check', CONTRACTOR, '/my-health-check', (page) => new DtRoundServer().serve(page)],
  ['Monthly plan of the PM', PM, '/monthly-plan', (page) => pipBoard().serve(page, PM)],
  ['Monthly plan of a contractor', CONTRACTOR, '/monthly-plan', (page) => pipBoard().serve(page, CONTRACTOR)],
]

for (const [name, user, path, serve] of PAGES) {
  test(`${name} comes in once`, async ({ page }) => {
    await signIn(page, user)
    await serve(page)
    await page.goto(path)
    await expect(page.locator('.ik-page')).toHaveClass(/is-entering/)
    await expect(page.locator('.ik-page .ik-card').first()).toBeVisible()
    await page.waitForTimeout(800)
    await page.evaluate(() => {
      window.replayed = []
      // The band's second ring starts late on the first page of a tab: that is its one time.
      document.addEventListener('animationstart', (event) => {
        if (!event.target.closest('.ik-band')) window.replayed.push(`${event.animationName} on ${event.target.className}`)
      }, true)
    })
    await expect(page.locator('.ik-page')).not.toHaveClass(/is-entering/)
    await page.waitForTimeout(400)
    expect(await page.evaluate(() => window.replayed)).toEqual([])
  })
}

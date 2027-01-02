// The contractor's own pages (UEP-83) in a real browser: Health check and Drive
// tests. What they do is in src/pages/contractorPages.test.jsx.
import { expect, test } from '@playwright/test'
import { axe, checkPages, expectOneScreen, open } from './dtAppChecks.js'
import { CONTRACTOR } from './fixtures.js'

const TESTS = { name: 'My drive tests', path: '/my-drive-tests?tab=todo', title: 'Drive tests', user: CONTRACTOR }
const BATCHES = { ...TESTS, name: 'My batches', path: '/my-drive-tests' }
const AGAIN = { ...TESTS, name: 'A batch with new villages', path: '/my-drive-tests?batch=905&tab=todo', title: 'Drive tests, batch DT-905' }
const CHECKS = { name: 'My health check', path: '/my-health-check', title: 'Health check', user: CONTRACTOR }

checkPages([
  BATCHES, TESTS, AGAIN, CHECKS,
  { ...TESTS, name: 'My sent drive tests', path: '/my-drive-tests?tab=submitted' },
  { ...CHECKS, name: 'My sent results', path: '/my-health-check?view=sent' },
])

test.describe('at the smallest screen', () => {
  test.use({ viewport: { width: 1280, height: 585 } })

  test('a drive test: the site ZIP, then the calendar', async ({ page }) => {
    await open(page, TESTS)
    const send = page.getByRole('button', { name: 'Send for approval' })
    // The date is asked once every village has passed.
    await expect(send).toHaveCount(0)
    await page.getByRole('button', { name: 'Help' }).click()
    expect(await axe(page)).toEqual([])
    await page.keyboard.press('Escape')
    await page.getByLabel('Site ZIP file').setInputFiles({ name: 'site.zip', mimeType: 'application/zip', buffer: Buffer.from('x') })
    await expect(page.getByText('All 8 villages passed')).toBeVisible()
    await expect(page.getByText('8 of 8', { exact: true })).toBeVisible()
    await send.click()
    await expect(page.getByText('Choose a date')).toBeVisible()
    await page.getByRole('button', { name: 'Pick a day' }).click()
    const calendar = page.getByRole('dialog', { name: 'Pick the drive test date' })
    await expect(calendar).toBeInViewport({ ratio: 1 })
    expect(await axe(page)).toEqual([])
    await calendar.getByRole('button', { name: /^Today/ }).click()
    await page.getByLabel('What did you change?').fill('Drove the village centre')
    await expect(send).toBeEnabled()
    await expectOneScreen(page)
    expect(await axe(page)).toEqual([])
    const sent = page.waitForRequest('**/work-items/1/drive-test')
    await send.click()
    await sent
    await expect(page.locator('.wk-toast')).toContainText('sent for approval')
  })

  test('a health check that is not normal', async ({ page }) => {
    await open(page, CHECKS)
    const first = page.getByRole('group', { name: /result$/ }).first()
    await first.getByRole('button', { name: 'Not normal' }).click()
    await page.getByLabel(/^What is wrong on/).fill('No power')
    await expectOneScreen(page)
    expect(await axe(page)).toEqual([])
  })
})

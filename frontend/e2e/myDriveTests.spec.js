// The contractor's own pages (UEP-83) in a real browser: Health check, Drive
// tests and Submissions. What they do is in src/pages/contractorPages.test.jsx.
import { expect, test } from '@playwright/test'
import { axe, checkPages, expectOneScreen, open } from './dtAppChecks.js'
import { CONTRACTOR } from './fixtures.js'

const TESTS = { name: 'My drive tests', path: '/my-drive-tests', title: 'Drive tests', user: CONTRACTOR }
const CHECKS = { name: 'My health check', path: '/my-health-check', title: 'Health check', user: CONTRACTOR }

checkPages([
  TESTS, CHECKS,
  { ...TESTS, name: 'My sent drive tests', path: '/my-drive-tests?tab=submitted' },
  { ...CHECKS, name: 'My sent results', path: '/my-health-check?view=sent' },
  { name: 'My submissions', path: '/my-submissions', title: 'Submissions', user: CONTRACTOR },
])

test.describe('at the smallest screen', () => {
  test.use({ viewport: { width: 1280, height: 585 } })

  test('a drive test: the calendar, a file with no village, then all of them', async ({ page }) => {
    await open(page, TESTS)
    const send = page.getByRole('button', { name: 'Send for approval' })
    await expect(send).toBeDisabled()
    await page.getByRole('button', { name: 'Pick a day' }).click()
    const calendar = page.getByRole('dialog', { name: 'Pick the drive test date' })
    await expect(calendar).toBeInViewport({ ratio: 1 })
    expect(await axe(page)).toEqual([])
    await calendar.getByRole('button', { name: /^Today/ }).click()
    const files = page.getByLabel('SSV report files')
    const zip = (name) => ({ name, mimeType: 'application/zip', buffer: Buffer.from('x') })
    await files.setInputFiles([zip('report.zip')])
    const ask = page.getByRole('dialog', { name: 'Which village is this report for?' })
    await expect(ask).toBeInViewport({ ratio: 1 })
    expect(await axe(page)).toEqual([])
    await ask.getByRole('button', { name: 'Skip this file' }).click()
    await files.setInputFiles(Array.from({ length: 8 }, (_, n) => zip(`SSV_${31010 + n}.zip`)))
    await expect(page.getByRole('heading', { name: 'All 96 items passed' })).toBeVisible()
    await expect(page.getByText('8 of 8', { exact: true })).toBeVisible()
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

// My drive tests (UEP-34) in a real browser: one screen at the two office
// resolutions, the calendar inside the window, and axe with contrast.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import * as F from './fixtures.js'
import { signIn } from './mockApi.js'

const VILLAGES = ['چاه مسافر', 'گلزار', 'باغ شاه', 'قلعه نو', 'کهنوج', 'رابر', 'هنزا', 'گوغر']
const day = (offset) => new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10)

const row = (i, extra) => ({
  work_item_id: i + 1, site_code: `KR-${String(i + 1).padStart(4, '0')}`, province: 'کرمان',
  site_type: 'New site', requested_technologies: ['2G', '3G', '4G'], on_air_date: day(90),
  sla_days: 14, days_since_assigned: Math.max(0, 20 - i), status: 'with_contractor',
  sent_back_comment: null,
  villages: VILLAGES.slice(0, 2 + (i % 6)).map((name, n) => ({ id: i * 10 + n, code: `V1${i}0${n}`, name })),
  ...extra,
})

const TODO = [
  row(0, { status: 'sent_back', sent_back_comment: 'The route did not cover the village centre.', villages: VILLAGES.map((name, n) => ({ id: n, code: `V100${n}`, name })) }),
  ...Array.from({ length: 29 }, (_, i) => row(i + 1)),
]
const SUBMITTED = [row(40, { drive_test_id: 1, execution_date: day(7), submitted_at: `${day(6)}T08:00:00Z`, days_waiting: 6 })]

async function open(page) {
  await signIn(page, F.CONTRACTOR)
  await page.route('**/api/v1/drive-tests/my/**', (route) => {
    const url = new URL(route.request().url())
    const body = url.pathname.endsWith('/counts')
      ? { todo: TODO.length, submitted: SUBMITTED.length }
      : url.searchParams.get('tab') === 'submitted' ? SUBMITTED : TODO
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  })
  await page.goto('/my-drive-tests')
  await expect(page.getByRole('heading', { level: 1, name: 'Drive tests' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Drive test date' })).toBeVisible()
  await page.waitForLoadState('networkidle')
}

const scroll = (page) => page.evaluate(() => {
  const el = document.scrollingElement
  const body = document.querySelector('.page-body')
  return {
    page: [el.scrollHeight - window.innerHeight, el.scrollWidth - window.innerWidth],
    body: body.scrollHeight - body.clientHeight,
  }
})

const inWindow = async (page, locator) => {
  const box = await locator.boundingBox()
  const size = page.viewportSize()
  return box.x >= 0 && box.y >= 0 && box.x + box.width <= size.width && box.y + box.height <= size.height
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }]) {
  test.describe(`${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport })

    test('does not scroll the page, and Send and the calendar stay in view', async ({ page }) => {
      await open(page)
      expect(await scroll(page)).toEqual({ page: [0, 0], body: 0 })
      expect(await inWindow(page, page.getByRole('button', { name: 'Send for approval' }))).toBe(true)
      expect(await inWindow(page, page.getByRole('columnheader', { name: 'Due' }))).toBe(true)
      await page.getByRole('button', { name: 'Choose date from calendar' }).click()
      const calendar = page.getByRole('dialog', { name: 'Choose drive test date' })
      await expect(calendar).toBeVisible()
      expect(await inWindow(page, calendar)).toBe(true)
      await page.screenshot({ path: `test-results/my-drive-tests-${viewport.width}.png` })
      expect(await scroll(page)).toEqual({ page: [0, 0], body: 0 })
    })

    test('has no axe violations, with the error and the sent state', async ({ page }) => {
      await open(page)
      const check = async () => {
        const result = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .include('.mdt-page')
          .analyze()
        expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`)).toEqual([])
      }
      // UEP-52: Send is locked until every village has its SSV report.
      const send = page.getByRole('button', { name: 'Send for approval' })
      await expect(send).toBeDisabled()
      await check()
      await page.locator('.mdt-panel input[type="file"][multiple]').setInputFiles(
        VILLAGES.map((_, n) => ({ name: `V100${n}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from('x') })),
      )
      await expect(send).toBeEnabled()
      await send.click()
      // The first row was sent back: it also asks what changed (UEP-40).
      await expect(page.getByRole('alert')).toHaveText(['Enter the drive test date', 'Say what you changed before sending it again.'])
      await page.screenshot({ path: `test-results/my-drive-tests-error-${viewport.width}.png` })
      await check()
      await page.getByRole('button', { name: 'Choose date from calendar' }).click()
      await check()
      await page.keyboard.press('Escape')
      await page.getByRole('tab', { name: /Submitted/ }).click()
      await expect(page.getByRole('complementary').getByText('Waiting for approval')).toBeVisible()
      const status = page.getByRole('cell', { name: /waiting \d+ d/ })
      expect(await status.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
      await page.screenshot({ path: `test-results/my-drive-tests-sent-${viewport.width}.png` })
      await check()
    })
  })
}

// UEP on a phone (UEP-93): every role opens its landing page, Explorer and its
// reports on every size of phone. Nothing moves sideways, no word is cut, a
// page that shows figures fits the screen, and axe finds nothing. Work is on
// the computer.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { PHONE_ROLES, settled, signInPhone } from './phoneServer.js'

const SIZES = [[360, 640], [390, 844], [430, 932], [844, 390]]
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const REPORTS = {
  'Drive test': '/reports/drive-test', Acceptance: '/reports/acceptance', Map: '/reports/map', Budget: '/reports/budget',
  Status: '/reports/status', 'Lifecycle gaps': '/reports/gaps', Ranking: '/reports/ranking', Activity: '/reports/activity',
}
const OF_ROLE = {
  pm: Object.keys(REPORTS),
  coordinator: Object.keys(REPORTS).filter((name) => name !== 'Budget'),
  contractor: Object.keys(REPORTS).filter((name) => !['Budget', 'Ranking'].includes(name)),
  viewer: Object.keys(REPORTS).filter((name) => name !== 'Budget'),
  'regional-manager': ['Map', 'Status', 'Lifecycle gaps', 'Activity'],
}
/** The pages for work, and who has them. */
const WORK = {
  pm: ['/health-check', '/drive-test', '/submissions', '/filing/ict', '/filing/cra', '/validation/ict', '/monthly-plan'],
  contractor: ['/my-health-check', '/my-drive-tests', '/my-submissions', '/filing/ict', '/monthly-plan'],
  NwgPlanning: ['/my-fix-queue', '/acceptance/basket'],
}

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, contextOptions: { reducedMotion: 'reduce' } })

/** What is wrong with the screen as it stands. */
const problems = (page) => page.evaluate(() => {
  const found = [], view = document.querySelector('.pn-view'), isLow = innerHeight < 640
  const over = (el, by = 1) => el.scrollWidth > el.clientWidth + by
  if (document.scrollingElement.scrollWidth > innerWidth) found.push('the page moves sideways')
  if (document.scrollingElement.scrollHeight > innerHeight) found.push('the page is longer than the screen')
  const isOpen = (el) => !el.closest('[inert]')
  for (const box of [...view.querySelectorAll('.pn-fit')].filter(isOpen)) {
    if (!isLow && box.scrollHeight > box.clientHeight + 1) found.push(`${box.scrollHeight - box.clientHeight}px do not fit`)
  }
  const texts = [...view.querySelectorAll('*')].filter((el) => isOpen(el) && !el.closest('.pn-hush, svg') && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
  for (const el of texts) {
    const style = getComputedStyle(el), box = el.getBoundingClientRect(), words = el.textContent.trim().slice(0, 40)
    if (!box.width) continue
    if (style.overflowX !== 'visible' && over(el)) found.push(`cut: ${words}`)
    const slides = el.closest('.pn-pages, .pn-seg, .pn-walk, .pn-run, .pn-card:has(> table)')
    if ((box.right > innerWidth + 1 || box.left < -1) && !(slides && over(slides) && getComputedStyle(slides).overflowX === 'auto')) found.push(`outside: ${words}`)
    if (parseFloat(style.fontSize) < 13.9) found.push(`${style.fontSize}: ${words}`)
  }
  return [...new Set(found)]
})
const axe = async (page) => (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)

async function check(page, name) {
  expect.soft(await problems(page), name).toEqual([])
  expect.soft(await axe(page), name).toEqual([])
}
async function visit(page, path) {
  await page.goto(path)
  await settled(page)
}

for (const [width, height] of SIZES) {
  test.describe(`${width}x${height}`, () => {
    test.use({ viewport: { width, height } })

    for (const [role] of PHONE_ROLES) {
      test(`${role}: landing page, list, Explorer and site`, async ({ page }) => {
        test.setTimeout(60000)
        const { errors } = await signInPhone(page, role)
        await visit(page, '/')
        await check(page, 'landing page')
        const number = page.locator('.pn-cells button, .pn-cells a').first()
        if (await number.count()) {
          await number.click()
          await settled(page)
          await expect(page.locator('.pn-rows')).toBeVisible()
          await check(page, 'list')
        }
        await visit(page, '/explorer')
        await check(page, 'Explorer')
        await visit(page, '/explorer/sites/3')
        await check(page, 'site')
        expect(errors).toEqual([])
      })
    }

    for (const [role, reports] of Object.entries(OF_ROLE)) {
      test(`${role}: Insights has its reports`, async ({ page }) => {
        await signInPhone(page, role)
        await visit(page, '/insights')
        const names = await page.getByRole('navigation', { name: 'Reports' }).locator('strong').allTextContents()
        expect(names).toEqual(reports)
        await check(page, 'Insights')
      })
      for (const report of reports) {
        test(`${role}: ${report}, every page`, async ({ page }) => {
          test.setTimeout(90000)
          const { errors } = await signInPhone(page, role)
          await visit(page, REPORTS[report])
          const tabs = page.getByRole('tablist', { name: `Pages of ${report}` }).getByRole('tab')
          expect(await tabs.count()).toBeGreaterThan(1)
          for (const tab of await tabs.all()) {
            await tab.click()
            await expect(tab).toHaveAttribute('aria-selected', 'true')
            await settled(page)
            await check(page, `${report}, ${await tab.textContent()}`)
          }
          expect(errors).toEqual([])
        })
      }
    }
  })
}

for (const [role, paths] of Object.entries(WORK)) {
  test(`${role}: pages for work say they are on the computer`, async ({ page }) => {
    await signInPhone(page, role)
    for (const path of paths) {
      await visit(page, path)
      await expect(page.getByRole('heading', { name: 'Open this on the computer' }), path).toBeVisible()
    }
    await check(page, 'a page for work')
  })
}

/** What a press opens over or after a page. */
const OPENED = {
  'the villages of a site': ['/explorer/sites/3', (page) => page.getByText('Villages', { exact: true }).first().click()],
  'the history of a site': ['/explorer/sites/3', (page) => page.getByText('History', { exact: true }).first().click()],
  'a letter': ['/explorer/sites/3', (page) => page.getByRole('button', { name: /ICT letter/ }).first().click()],
  'the filters of Explorer': ['/explorer', (page) => page.getByRole('button', { name: 'Filters' }).click()],
  'the account': ['/home', (page) => page.getByRole('button', { name: 'Your account' }).click()],
  'the filters of a report': ['/reports/drive-test', (page) => page.getByRole('button', { name: 'Filters' }).click()],
  'the details of a number': ['/reports/drive-test?page=why', (page) => page.locator('.pn-panel:not([inert]) .pn-lines button').first().click()],
  'one person of Ranking': ['/reports/ranking', (page) => page.locator('.pn-panel:not([inert]) tbody button').first().click()],
  'the holders of a gap': ['/reports/gaps', (page) => page.locator('.pn-panel:not([inert]) button').first().click()],
  'the account of a year': ['/reports/budget?page=years', (page) => page.locator('.pn-panel:not([inert]) .pn-lines button').first().click()],
}
for (const [name, [path, press]] of Object.entries(OPENED)) {
  test(`opens ${name}`, async ({ page }) => {
    const { errors } = await signInPhone(page)
    await visit(page, path)
    const before = await page.locator('.pn').innerText()
    await press(page)
    await expect.poll(() => page.locator('.pn').innerText()).not.toBe(before)
    await settled(page)
    await check(page, name)
    expect(errors).toEqual([])
  })
}

test('text at 200% moves nothing sideways and cuts nothing', async ({ page }) => {
  test.setTimeout(90000)
  await signInPhone(page)
  for (const path of ['/home', '/explorer', '/explorer/sites/3', '/insights', ...Object.values(REPORTS)]) {
    await visit(page, path)
    await page.addStyleTag({ content: 'html { font-size: 200% !important }' })
    await expect.poll(() => page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.pn h1, .pn h2')).fontSize))).toBeGreaterThan(28)
    const found = (await problems(page)).filter((what) => !what.endsWith('do not fit'))
    expect.soft(found, path).toEqual([])
  }
})

test('a page the person may not open says so', async ({ page }) => {
  await signInPhone(page, 'contractor')
  await visit(page, '/reports/budget')
  await expect(page.locator('.pn')).toContainText(/access/i)
  await check(page, 'no access')
})

test('back closes the sheet, then the list, then the page', async ({ page }) => {
  await signInPhone(page)
  await visit(page, '/home')
  await page.locator('.pn-cells button, .pn-cells a').first().click()
  await settled(page)
  const list = page.url()
  await page.getByRole('button', { name: /^Export/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Export' })
  await expect(sheet).toBeVisible()
  expect(await axe(page)).toEqual([])
  await page.goBack()
  await expect(sheet).toBeHidden()
  expect(page.url()).toBe(list)
  await page.goBack()
  await expect(page).toHaveURL(/\/home$/)
})

test('Escape closes a sheet and gives the focus back', async ({ page }) => {
  await signInPhone(page)
  await visit(page, '/reports/status')
  const button = page.getByRole('button', { name: 'Export' })
  await button.focus()
  await page.keyboard.press('Enter')
  const sheet = page.getByRole('dialog', { name: 'Export' })
  await expect(sheet).toBeVisible()
  for (let i = 0; i < 6; i += 1) await page.keyboard.press('Tab')
  expect(await sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true)
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  await expect(button).toBeFocused()
})

test('a report is saved as the file of the computer', async ({ page }) => {
  await signInPhone(page)
  await page.route('**/api/v1/kpi/status.xlsx**', (route) => route.fulfill({
    body: 'file', contentType: 'application/octet-stream', headers: { 'content-disposition': 'attachment; filename="UEP_status.xlsx"' },
  }))
  await visit(page, '/reports/status')
  await page.getByRole('button', { name: 'Export' }).click()
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save' }).click()])
  expect(file.suggestedFilename()).toBe('UEP_status.xlsx')
})

test('without a connection an opened page stays, and a new one says why it is empty', async ({ page }) => {
  await signInPhone(page)
  const go = (name) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click()
  await visit(page, '/insights')
  const figures = await page.locator('.pn-hub').textContent()
  await go('Explorer')
  await page.locator('a.pn-row').first().waitFor()
  await page.route('**/api/v1/**', (route) => route.abort('internetdisconnected'))
  await go('Insights')
  await expect(page.getByText(/^No connection\. Figures of \d\d:\d\d/)).toBeVisible()
  await expect(page.locator('.pn-hub')).toHaveText(figures)
  await check(page, 'held figures')
  await go('Explorer')
  await page.locator('a.pn-row').first().click()
  await expect(page.getByRole('heading', { name: 'No connection' }).first()).toBeVisible()
  await check(page, 'no connection')
})

test('UEP that does not answer is not called a lost connection', async ({ page }) => {
  await signInPhone(page)
  await page.route('**/api/v1/kpi/status**', (route) => route.fulfill({ status: 502, body: '' }))
  await page.goto('/reports/status')
  await expect(page.getByRole('heading', { name: 'UEP does not answer' }).first()).toBeVisible({ timeout: 15000 })
  await check(page, 'no answer')
})

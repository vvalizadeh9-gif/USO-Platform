// Health check and Drive test, the staff pages (UEP-83), in a real browser:
// their layout at every screen size, WCAG 2.2 AA, the keyboard, and what moves.
// What the pages do is in src/pages/dtapp/staffPages.test.jsx; the whole way of
// one site is in dtRound.spec.js.
import { expect, test } from '@playwright/test'
import { checkLines } from './assignFixtures.js'
import { PM } from './fixtures.js'
import { axe, checkPages, expectOneScreen, open } from './dtAppChecks.js'

const ASSIGN = { name: 'Assign health checks', path: '/health-check', title: 'Health check assignment' }
const ASSIGNED = { name: 'Assignment history', path: '/health-check?tab=assign&view=history', title: 'Health check assignment' }
const RESULTS = { name: 'Health check results', path: '/health-check?tab=checks', title: 'Health check review' }
const PROBLEMS = { name: 'Problematic basket', path: '/health-check?tab=remediation', title: 'Problematic sites' }
const DT_ASSIGN = { name: 'Assign drive tests', path: '/drive-test', title: 'Drive test assignment' }
const REVIEW = { name: 'Drive test review', path: '/drive-test?tab=tests', title: 'Drive test review' }
const HISTORY = { name: 'History of sites', path: '/drive-test?tab=history', title: 'History' }

const COORDINATOR = { ...PM, role: { name: 'Coordinator' } }
const DT_ASSIGNED = { name: 'Drive test assignment history', path: '/drive-test?tab=assign&view=history', title: 'Drive test assignment' }
const PASTE = { name: 'Paste a list', path: '/health-check?tab=assign&view=paste', title: 'Health check assignment', setUp: (page) => page.route('**/api/v1/assignments/check', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(checkLines(route.request().postDataJSON())) })) }
const MOVE = { name: 'Move to another contractor', path: '/health-check?tab=assign&view=move', title: 'Health check assignment' }
const LIST = [...Array.from({ length: 60 }, (_, i) => `SITE-${10000 + i}-Macro`), 'SITE-20001-Macro', 'S9999-New site'].join('\n')

checkPages([
  ASSIGN, ASSIGNED, RESULTS, PROBLEMS, DT_ASSIGN, REVIEW, HISTORY,
  PASTE, MOVE, DT_ASSIGNED,
  { name: 'Move drive tests', path: '/drive-test?tab=assign&view=move', title: 'Drive test assignment' },
  { name: 'Progress of a coordinator', path: '/health-check', title: 'Health check assignment', user: COORDINATOR },
  { name: 'Asked to move', path: '/health-check?tab=remediation&view=moves', title: 'Problematic sites' },
  { name: 'With contractors', path: '/drive-test?tab=tests&view=with', title: 'Drive test review' },
  { name: 'Past drive tests', path: '/drive-test?tab=history&view=tests', title: 'History' },
  { name: 'Past health checks', path: '/drive-test?tab=history&view=checks', title: 'History' },
  { name: 'My actions', path: '/drive-test?tab=history&view=mine', title: 'History' },
])

test.describe('the forms at the smallest screen', () => {
  test.use({ viewport: { width: 1280, height: 585 } })

  test('assign with every site ticked', async ({ page }) => {
    await open(page, DT_ASSIGN)
    await page.getByRole('checkbox', { name: 'Select all' }).check()
    await expect(page.getByRole('button', { name: /^Assign 38 to/ })).toBeInViewport({ ratio: 1 })
    await expectOneScreen(page)
    expect(await axe(page)).toEqual([])
  })

  test('a pasted list, with lines that cannot be assigned', async ({ page }) => {
    await open(page, PASTE)
    await page.getByLabel(/^Site ID-Site type/).fill(LIST)
    await expect(page.getByRole('button', { name: /^Assign 60 to/ })).toBeInViewport({ ratio: 1 })
    await expect(page.getByText('Site not found')).toBeVisible()
    if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/pasted.png` })
    await expectOneScreen(page)
    expect(await axe(page)).toEqual([])
  })

  test('sites that move to another contractor', async ({ page }) => {
    await open(page, MOVE)
    await page.getByRole('checkbox', { name: /^Select SITE/ }).first().check()
    await page.getByRole('radio').first().click()
    await page.getByLabel(/^Why/).fill('No team there')
    if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/moving.png` })
    await expect(page.getByRole('button', { name: /^Move 1 to/ })).toBeInViewport({ ratio: 1 })
    await expectOneScreen(page)
    expect(await axe(page)).toEqual([])
  })

  test('a result that is not ready', async ({ page }) => {
    await open(page, RESULTS)
    await page.getByRole('checkbox', { name: 'Select HC1-1' }).check()
    await expect(page.getByRole('button', { name: 'Send to drive test' })).toBeDisabled()
    await page.getByRole('button', { name: 'Send to problematic' }).click()
    await expect(page.getByRole('button', { name: 'Send to basket' })).toBeInViewport({ ratio: 1 })
    await expectOneScreen(page)
    expect(await axe(page)).toEqual([])
  })

  test('a drive test that goes back, and several at once', async ({ page }) => {
    await open(page, REVIEW)
    await page.getByRole('button', { name: 'Send back' }).click()
    await page.getByRole('radio').first().click()
    await expect(page.getByRole('button', { name: /^Send back as round/ })).toBeEnabled()
    await expectOneScreen(page)
    expect(await axe(page)).toEqual([])
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await page.getByRole('checkbox', { name: 'Select all' }).check()
    await expect(page.getByRole('button', { name: 'Confirm 30 as drive-tested' })).toBeInViewport({ ratio: 1 })
    await expectOneScreen(page)
  })

  test('a fix that is done', async ({ page }) => {
    await open(page, PROBLEMS)
    await page.getByRole('button', { name: /^Mark fixed for/ }).click()
    await page.getByLabel('What was done?').fill('Power is back')
    await expect(page.getByRole('button', { name: 'Mark fixed' })).toBeInViewport({ ratio: 1 })
    await expectOneScreen(page)
    expect(await axe(page)).toEqual([])
  })

  test('the history of a site at the side', async ({ page }) => {
    await open(page, ASSIGN)
    await page.locator('.dta-code').first().click()
    const panel = page.getByRole('dialog')
    await expect(panel.getByRole('link', { name: 'Open in Explorer' })).toBeInViewport({ ratio: 1 })
    await expectOneScreen(page)
    expect(await axe(page)).toEqual([])
    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()
    await expect(page.locator('.dta-code').first()).toBeFocused()
  })
})

test('a list goes on as it is scrolled, under a header that stays', async ({ page }) => {
  await open(page, ASSIGN)
  const list = page.locator('.wk-rows')
  await expect(list.locator('tbody tr')).toHaveCount(80)
  await list.evaluate((el) => el.scrollTo(0, el.scrollHeight))
  await expect.poll(() => list.locator('tbody tr').count()).toBeGreaterThan(80)
  await expect(list.locator('thead th').first()).toBeInViewport()
})

test('an assignment needs no mouse', async ({ page }) => {
  await open(page, DT_ASSIGN)
  await page.route('**/api/v1/work-items/assign', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"assigned":1,"batch_id":1}' }))
  await page.getByRole('checkbox', { name: /^Select SITE/ }).first().focus()
  await page.keyboard.press('Space')
  await page.getByRole('radio', { checked: true }).focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('radio', { checked: true })).toBeFocused()
  await page.getByRole('button', { name: /^Assign 1 to/ }).focus()
  const sent = page.waitForRequest('**/api/v1/work-items/assign')
  await page.keyboard.press('Enter')
  await sent
  await expect(page.locator('.wk-toast')).toContainText('1 site assigned to')
})

test('an entrance plays once: typing in the find field moves nothing in again', async ({ page }) => {
  await open(page, ASSIGN)
  await page.waitForTimeout(900)
  await page.evaluate(() => {
    window.started = []
    document.addEventListener('animationstart', (e) => window.started.push(e.animationName), true)
  })
  await page.getByRole('combobox', { name: 'Find a site or village in this list' }).fill('SITE-1')
  await page.waitForTimeout(400)
  expect(await page.evaluate(() => window.started.filter((name) => !name.startsWith('uep-search')))).toEqual([])
})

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
const PROBLEMS = { name: 'Problems with the fix teams', path: '/health-check?tab=checks&view=teams', title: 'Health check review' }
const REPEAT = { name: 'Repeat drive tests', path: '/drive-test?tab=repeat', title: 'Repeat drive tests' }
const FIXES = { name: 'Fix queue', path: '/my-fix-queue', title: 'Fix queue', user: { ...PM, role: { name: 'CpgPower' } } }
const DT_ASSIGN = { name: 'Assign drive tests', path: '/drive-test', title: 'Drive test assignment' }
const REVIEW = { name: 'Drive test review', path: '/drive-test?tab=tests', title: 'Drive test review' }
const HISTORY = { name: 'History of sites', path: '/drive-test?tab=history', title: 'Site history' }

const COORDINATOR = { ...PM, role: { name: 'Coordinator' } }
const DT_ASSIGNED = { name: 'Drive test assignment history', path: '/drive-test?tab=assign&view=history', title: 'Drive test assignment' }
const PASTE = { name: 'Paste a list', path: '/health-check?tab=assign&view=paste', title: 'Health check assignment', setUp: (page) => page.route('**/api/v1/assignments/check', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(checkLines(route.request().postDataJSON())) })) }
const MOVE = { name: 'Move to another contractor', path: '/health-check?tab=assign&view=history', title: 'Health check assignment', press: /^Move \d+ waiting/ }
const LIST = [...Array.from({ length: 60 }, (_, i) => `SITE-${10000 + i}-Macro`), 'SITE-20001-Macro', 'S9999-New site'].join('\n')

checkPages([
  ASSIGN, ASSIGNED, RESULTS, PROBLEMS, DT_ASSIGN, REVIEW, REPEAT, HISTORY, FIXES,
  PASTE, MOVE, DT_ASSIGNED,
  { name: 'Move drive tests', path: '/drive-test?tab=assign&view=history', title: 'Drive test assignment', row: 'DT-899', press: /^Move \d+ waiting/ },
  { name: 'Progress of a coordinator', path: '/health-check', title: 'Health check assignment', user: COORDINATOR },
  { name: 'Problems that wait for the PM', path: '/health-check?tab=checks&view=yours', title: 'Health check review' },
  { name: 'Resolved problems', path: '/health-check?tab=checks&view=fixed', title: 'Health check review' },
  { ...FIXES, name: 'Fix queue history', path: '/my-fix-queue?view=history' },
  { name: 'Past drive tests', path: '/drive-test?tab=tests&view=history', title: 'Drive test review' },
  { name: 'Past health checks', path: '/health-check?tab=checks&view=done', title: 'Health check review' },
  { name: 'My actions', path: '/drive-test?tab=history&view=mine', title: 'Site history' },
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
    await page.getByRole('checkbox', { name: 'Select HC1-7' }).uncheck()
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
    await page.getByRole('button', { name: 'Send 1 to problematic' }).click()
    await expect(page.getByRole('button', { name: /^Send 1 site$/ })).toBeInViewport({ ratio: 1 })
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

  test('a problem that goes to another team, and one that is not fixed', async ({ page }) => {
    await open(page, PROBLEMS)
    // Nothing scrolls: ten sites, and three boxes of one height.
    await expect(page.locator('.wk-rows tbody tr')).toHaveCount(10)
    const heights = await page.locator('.fx-three > *').evaluateAll((boxes) => boxes.map((box) => Math.round(box.getBoundingClientRect().height)))
    expect(new Set(heights).size).toBe(1)
    await page.getByRole('button', { name: 'Send to a team' }).click()
    await page.getByRole('radio').first().click()
    await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeInViewport({ ratio: 1 })
    await expectOneScreen(page)
    expect(await axe(page)).toEqual([])
  })

  test('a fix that is not my area', async ({ page }) => {
    await open(page, FIXES)
    await page.getByRole('button', { name: 'Not my area' }).click()
    await page.getByRole('radio').first().click()
    await page.getByLabel(/^Why/).fill('This is a power problem')
    await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeInViewport({ ratio: 1 })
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

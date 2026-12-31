// ICT and CRA validation (UEP-82) against the fixture server: a whole letter,
// one village, the reason and owner, comments and Undo at the left; the
// letter's scan, Excel file and email at the right. The full round of a
// recovered village is in acceptanceRefined.spec.js.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { AcceptanceServer } from './acceptanceFixtures.js'
import { PM } from './fixtures.js'
import { signIn } from './mockApi.js'

const COORDINATOR = { ...PM, username: 'coordinator', full_name: 'Sara Ahmadi', role: { ...PM.role, name: 'Coordinator' } }
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const HOLD = 6500

async function open(page, authority = 'ICT') {
  const acceptance = new AcceptanceServer()
  await signIn(page, COORDINATOR, { acceptance })
  await page.goto(`/validation/${authority.toLowerCase()}`)
  await expect(page.getByRole('heading', { level: 1, name: `${authority} validation` })).toBeVisible()
  await expect(page.locator('.av-group-line').first()).toBeVisible()
  return acceptance
}
const openLetter = async (page, name) => {
  await page.getByRole('button', { name }).first().click()
  await expect(page.locator('.av-viewer')).toBeVisible()
}

async function axe(page) {
  await page.waitForTimeout(700)
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze()
  return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`)
}

test('a coordinator confirms a letter, returns a village and undoes one', async ({ page }) => {
  await page.clock.install()
  const acceptance = await open(page)
  await openLetter(page, /^Letter 9870/)
  await page.getByRole('checkbox', { name: 'Select 2316004' }).check()
  await page.getByRole('button', { name: 'Confirm 1 village' }).click()
  await page.clock.runFor(500)
  await expect(page.locator('.wk-toast')).toContainText('1 village confirmed')
  await expect(page.locator('.av-groups')).not.toContainText('2316004')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('.av-groups')).toContainText('2316004')
  await page.clock.runFor(HOLD)
  expect(acceptance.sent).toEqual([])

  await page.getByRole('checkbox', { name: 'Select 2316004' }).check()
  await page.getByRole('button', { name: 'Return', exact: true }).click()
  await page.locator('.av-foot-form .wk-pick').click()
  await page.getByRole('option', { name: 'Wrong attachment' }).click()
  await page.getByRole('button', { name: 'Return 1 village' }).click()
  await page.clock.runFor(HOLD)
  await expect.poll(() => acceptance.sent.length).toBe(1)
  expect(acceptance.sent[0].body).toMatchObject({ authority: 'ICT', decision: 'return', shared_reason: 'Wrong attachment' })

  await page.getByRole('checkbox', { name: 'Select all of letter 9870' }).check()
  await page.keyboard.press('c')
  await page.clock.runFor(HOLD)
  await expect.poll(() => acceptance.sent.length).toBe(2)
  expect(acceptance.sent[1].body.decision).toBe('confirm')
  expect(acceptance.sent[1].body.items).toHaveLength(3)
})

test('another reason and owner go with the confirm, and one comment goes to a whole letter', async ({ page }) => {
  const acceptance = await open(page)
  await openLetter(page, /^Letter 9941/)
  await page.locator('.av-why.is-open-to-change').first().click()
  await page.locator('.av-foot-form .wk-pick').first().click()
  await page.getByRole('option', { name: /Coverage/ }).click()
  await page.getByRole('button', { name: 'Save change' }).click()
  await expect(page.locator('.av-why.is-open-to-change').first()).toContainText('NWG RND')
  await page.getByRole('button', { name: 'Comment', exact: true }).click()
  await page.getByLabel('Comment').last().fill('Checked with the region')
  await page.getByRole('button', { name: 'Save comment' }).click()
  await expect.poll(() => acceptance.sent.at(-1)?.body).toMatchObject({ choice: 'comment', comment: 'Checked with the region' })
  await page.getByRole('button', { name: /^Confirm \d+ villages$/ }).click()
  await expect.poll(() => acceptance.sent.at(-1).body.decision, { timeout: 12000 }).toBe('confirm')
  expect(acceptance.sent.at(-1).body.items).toContainEqual(expect.objectContaining({ category: 'ict_coverage', owner: 'NwgPlanning' }))
})

test('the scan, the Excel file and the email read at the right; the full screen closes on Escape', async ({ page }) => {
  await open(page)
  await openLetter(page, /^Letter 9870/)
  const viewer = page.getByRole('region', { name: 'Letter 9870' })
  await expect(viewer.locator('iframe')).toHaveAttribute('src', /#navpanes=0&page=1&view=FitH$/)
  await viewer.getByRole('button', { name: 'Excel' }).click()
  await expect(viewer.locator('tr.is-hit')).toContainText('2316004')
  const full = viewer.getByRole('button', { name: 'Full screen' })
  await full.click()
  const dialog = page.getByRole('dialog', { name: /full screen/ })
  await expect(dialog).toBeVisible()
  expect(await axe(page)).toEqual([])
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(full).toBeFocused()
  await page.goto('/validation/cra')
  await page.getByRole('button', { name: /^Letter 77/ }).click()
  await expect(page.locator('.lf-email')).toContainText('accepted for 3G and 4G')
})

for (const authority of ['ICT', 'CRA']) test(`no WCAG 2.2 AA violations in ${authority} validation and its forms`, async ({ page }) => {
  await open(page, authority)
  expect(await axe(page)).toEqual([])
  await openLetter(page, /^Letter/)
  await page.getByRole('button', { name: 'Return', exact: true }).click()
  await page.getByRole('button', { name: /^Return \d+ villages$/ }).click()
  await expect(page.getByText('Pick a reason.')).toBeVisible()
  expect(await axe(page)).toEqual([])
})

for (const [width, height] of [[1280, 585], [1366, 768], [1536, 730], [1920, 1080], [2560, 1440]]) {
  test(`fits ${width}x${height} without scrolling the page or cutting text`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await open(page)
    await openLetter(page, /^Letter 9941/)
    // Not 'networkidle': the browser's PDF reader can keep the frame's request
    // open, and the network is then never idle.
    await expect(page.locator('.av-viewer iframe')).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    const over = await page.evaluate(() => ({
      page: [document.scrollingElement.scrollHeight - window.innerHeight, document.scrollingElement.scrollWidth - window.innerWidth],
      wide: [...document.querySelectorAll('.ik-stage, .wk-rows')].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className),
      cut: [...document.querySelectorAll('.wk-foot button, .wk-foot p, .av-techs, .av-act, .av-group-line b, .av-viewer-bar button')]
        .filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline').map((el) => el.textContent),
    }))
    expect(Math.max(...over.page)).toBeLessThanOrEqual(0)
    expect(over.wide).toEqual([])
    expect(over.cut).toEqual([])
    await expect(page.getByRole('button', { name: /^Confirm \d+ villages$/ })).toBeInViewport()
  })
}

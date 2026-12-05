// The layout contract: at the two office resolutions, the browser page never
// scrolls on the one-screen pages. Long lists scroll inside their card, and
// the assignment dock stays on screen.
import { expect, test } from '@playwright/test'
import { signIn } from './mockApi.js'

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
]

// UEP-32: ICT filing, CRA filing, Fill by letter; Insights › Acceptance baskets.
const CASE_PAGES = [
  { name: 'ICT filing', path: '/filing/ict', ready: 'ICT filing', fits: true },
  { name: 'CRA filing', path: '/filing/cra', ready: 'CRA filing', fits: true },
  { name: 'Fill by letter', path: '/filing/ict/letter', ready: 'Fill by letter', fits: true },
  { name: 'Acceptance baskets', path: '/insights/acceptance-baskets', ready: 'Acceptance baskets', fits: true },
]

const PAGES = [
  { name: 'DT dashboard', path: '/reports/drive-test', ready: 'On air vs DT done', fits: true },
  // The Monthly Plan tabs: monthlyPlan.spec.js.
  // The Health check, Drive test and Explorer list pages: workPages.spec.js.
  // Explorer's site record page: explorer.spec.js.
  { name: 'Acceptance Fully accepted', path: '/reports/acceptance', ready: 'Fully accepted against plan', fits: true },
  { name: 'Acceptance ICT', path: '/reports/acceptance?tab=ict', ready: 'ICT approvals against plan', fits: true },
  { name: 'Acceptance CRA', path: '/reports/acceptance?tab=cra', ready: 'CRA approvals against plan', fits: true },
  {
    name: 'Acceptance ICT table',
    path: '/reports/acceptance?tab=ict',
    ready: 'ICT approvals against plan',
    fits: true,
    before: (page) => page.getByRole('button', { name: 'Table' }).click(),
  },
  // UEP-21 Submissions: all three views and a batch (1366×768 in submissions.spec.js).
  { name: 'Submissions Ready', path: '/submissions', ready: 'Ready to submit', fits: true },
  { name: 'Submissions Batches', path: '/submissions?view=batches', ready: 'All batches', fits: true },
  { name: 'Submissions Follow up', path: '/submissions?view=follow-up', ready: 'Sent, not in Mojri after 30 days', fits: true },
  { name: 'Submissions batch', path: '/submissions/batches/40', ready: 'Batch #40', fits: true },
  // UEP-22: Filing and Baskets (1366×768 too, below).
  ...CASE_PAGES,
]

async function pageScroll(page) {
  return page.evaluate(() => {
    const el = document.scrollingElement
    return {
      scrollHeight: el.scrollHeight,
      scrollWidth: el.scrollWidth,
      innerHeight: window.innerHeight,
      innerWidth: window.innerWidth,
    }
  })
}

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport })

    for (const p of PAGES) {
      test(`${p.name} does not scroll the page`, async ({ page }) => {
        await signIn(page)
        await page.goto(p.path)
        await expect(page.getByRole('heading', { name: p.ready }).first()).toBeVisible()
        if (p.before) await p.before(page)
        // Measure the settled page: every read answered (some deliberately
        // late -- see mockApi.js) and a frame for layout to follow.
        await page.waitForLoadState('networkidle')
        await page.waitForTimeout(300)

        const m = await pageScroll(page)
        expect(m.scrollHeight).toBeLessThanOrEqual(m.innerHeight)
        expect(m.scrollWidth).toBeLessThanOrEqual(m.innerWidth)

        // The one-screen designs fit whole: their body does not fall back to
        // scrolling inside the frame either.
        if (p.fits) {
          const body = await page.locator('.page-body').evaluate((el) => [el.scrollHeight, el.clientHeight])
          expect(body[0]).toBeLessThanOrEqual(body[1])
        }

        if (p.table) {
          const scroller = page.locator('.table-scroll').first()
          const inner = await scroller.evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight }))
          expect(inner.sh).toBeGreaterThan(inner.ch)
          await scroller.evaluate((el) => el.scrollTo(0, el.scrollHeight))
          await expect(scroller.locator('thead th').first()).toBeInViewport()
        }
        if (p.dock) {
          await expect(page.locator('.assign-dock')).toBeInViewport()
        }

        if (process.env.SCREENSHOTS) {
          await page.screenshot({
            path: `${process.env.SCREENSHOTS}/${p.name.replace(/\W+/g, '-')}-${viewport.width}.png`,
          })
        }
      })
    }
  })
}

// UEP-13 §3.11: Home (footer on the bottom edge) and Lifecycle gaps (cards to
// the bottom) fill the screen without scrolling it, down to 1280×720.
for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1366, height: 768 },
  { width: 1280, height: 720 },
]) {
  test.describe(`full-height pages ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport })

    test('Home pins its footer and does not scroll', async ({ page }) => {
      await signIn(page)
      await page.goto('/home')
      await page.waitForLoadState('networkidle')
      const m = await pageScroll(page)
      expect(m.scrollHeight).toBeLessThanOrEqual(m.innerHeight)
      const outlet = await page.locator('.page-outlet').evaluate((el) => [el.scrollHeight, el.clientHeight])
      expect(outlet[0]).toBeLessThanOrEqual(outlet[1])
      const footer = await page.locator('.hf-footer').boundingBox()
      const main = await page.locator('.page-outlet').boundingBox()
      expect(Math.abs(footer.y + footer.height - (main.y + main.height))).toBeLessThanOrEqual(24)
    })

    test('Lifecycle gaps fills the viewport and does not scroll', async ({ page }) => {
      await signIn(page)
      await page.goto('/reports/gaps')
      await expect(page.getByRole('heading', { name: 'Lifecycle gaps' })).toBeVisible()
      await page.waitForLoadState('networkidle')
      const m = await pageScroll(page)
      expect(m.scrollHeight).toBeLessThanOrEqual(m.innerHeight)
      const body = await page.locator('.page-body').evaluate((el) => [el.scrollHeight, el.clientHeight])
      expect(body[0]).toBeLessThanOrEqual(body[1])
    })
  })
}

// UEP-22 §6: Filing and Baskets fit the second office resolution as well,
// their lists scrolling inside their panels.
test.describe('acceptance cases 1366×768', () => {
  test.use({ viewport: { width: 1366, height: 768 } })

  for (const p of CASE_PAGES) {
    test(`${p.name} does not scroll the page`, async ({ page }) => {
      await signIn(page)
      await page.goto(p.path)
      await expect(page.getByRole('heading', { name: p.ready }).first()).toBeVisible()
      await page.waitForLoadState('networkidle')
      await page.waitForTimeout(300)
      const m = await pageScroll(page)
      expect(m.scrollHeight).toBeLessThanOrEqual(m.innerHeight)
      expect(m.scrollWidth).toBeLessThanOrEqual(m.innerWidth)
      const body = await page.locator('.page-body').evaluate((el) => [el.scrollHeight, el.clientHeight])
      expect(body[0]).toBeLessThanOrEqual(body[1])
    })
  }
})

// UEP-32 §2.4: the filling panel never scrolls -- a three-technology village
// with a rejection, the category box and the letter row, at 1366×768.
test.describe('filling panel 1366×768', () => {
  test.use({ viewport: { width: 1366, height: 768 } })

  test('a rejected three-technology village fits without scrolling', async ({ page }) => {
    await signIn(page)
    await page.goto('/filing/ict')
    await expect(page.getByRole('heading', { name: 'ICT filing' })).toBeVisible()
    const panel = page.getByRole('region', { name: 'Filling panel' })
    await panel.getByRole('button', { name: 'All approved' }).click()
    await panel.getByRole('group', { name: '4G result' }).getByRole('button', { name: /Rejected/ }).click()
    await expect(panel.getByText('Letter number')).toBeVisible()
    await page.waitForTimeout(300)
    const body = await panel.locator('.fr-panel-body').evaluate((el) => [el.scrollHeight, el.clientHeight])
    expect(body[0]).toBeLessThanOrEqual(body[1])
    await expect(panel.getByRole('button', { name: /Submit and next/ })).toBeInViewport()
    await expect(panel.getByRole('textbox', { name: /Comment/ })).toBeInViewport()
    const m = await pageScroll(page)
    expect(m.scrollHeight).toBeLessThanOrEqual(m.innerHeight)
    if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/filing-panel-1366.png` })
  })

  test('reduced motion turns the motion off', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await signIn(page)
    await page.goto('/filing/ict')
    await expect(page.getByRole('heading', { name: 'ICT filing' })).toBeVisible()
    const anim = await page.locator('.fr-bar-seg').first().evaluate((el) => getComputedStyle(el).animationName)
    expect(anim).toBe('none')
  })
})

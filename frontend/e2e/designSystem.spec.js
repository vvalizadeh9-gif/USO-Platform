// One design system (UEP-13 §3.16): every page renders in IBM Plex (Vazirmatn
// for Persian data), never Inter (except on Home, UEP-73, and in the framed pages, UEP-75); no element is painted in the retired Cobalt
// blues; every icon is Carbon. Then a committed screenshot of each page at
// 1440×900, for PM and Contractor, so a drift shows up as a diff.
import { expect, test } from '@playwright/test'
import { openAdmin } from './adminServer.js'
import * as F from './fixtures.js'
import { signIn } from './mockApi.js'

const OLD_BLUES = ['rgb(47, 95, 208)', 'rgb(36, 81, 192)', 'rgb(29, 63, 153)']

const PM_PAGES = [
  { name: 'home', path: '/home' },
  { name: 'dt-dashboard', path: '/reports/drive-test' },
  { name: 'acceptance-dashboard', path: '/reports/acceptance' },
  { name: 'status', path: '/reports/status' },
  { name: 'status-national', path: '/reports/status?tab=national' },
  { name: 'map', path: '/reports/map' },
  { name: 'lifecycle-gaps', path: '/reports/gaps' },
  { name: 'user-activity', path: '/admin/activity' },
  { name: 'explorer', path: '/explorer' },
  { name: 'health-check', path: '/health-check' },
  { name: 'drive-test', path: '/drive-test' },
  { name: 'submissions', path: '/submissions' },
  { name: 'filing', path: '/filing' },
  { name: 'monthly-plan', path: '/monthly-plan' },
  { name: 'admin-today', path: '/admin' },
  { name: 'admin-data', path: '/admin/data' },
]

const CONTRACTOR_PAGES = [
  { name: 'home', path: '/home' },
  { name: 'hc-check', path: '/my-health-check' },
  { name: 'in-progress', path: '/my-drive-tests' },
  { name: 'my-submissions', path: '/my-submissions' },
  { name: 'filing', path: '/filing' },
  { name: 'monthly-plan', path: '/monthly-plan' },
]

/** Every rendered element's computed font and colours, in one pass. */
async function audit(page) {
  return page.evaluate((oldBlues) => {
    const out = { inter: [], oldBlue: [], lucide: document.querySelectorAll('svg.lucide').length }
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el)
      if (cs.display === 'none') continue
      if (/\bInter\b/.test(cs.fontFamily) && !el.closest('.uep-home-page, .hd-root.is-home, .ik-page, .ik-side, .uep-rail, .ik-drawer-root, .wk-pop, .wk-ask-root, .adm-app')) out.inter.push(el.tagName)
      for (const prop of ['color', 'backgroundColor', 'borderTopColor', 'fill', 'stroke']) {
        if (oldBlues.includes(cs[prop])) out.oldBlue.push(`${el.tagName}.${el.className}:${prop}`)
      }
    }
    return out
  }, OLD_BLUES)
}

for (const [role, user, pages] of [
  ['PM', F.PM, PM_PAGES],
  ['Contractor', F.CONTRACTOR, CONTRACTOR_PAGES],
]) {
  test.describe(`${role} pages`, () => {
    test.use({ viewport: { width: 1440, height: 900 } })

    for (const p of pages) {
      test(`${p.name} is on the UEP design system`, async ({ page }) => {
        if (p.path.startsWith('/admin')) await openAdmin(page, p.path, { user })
        else {
          await signIn(page, user)
          await page.goto(p.path)
        }
        await page.waitForLoadState('networkidle')
        await page.waitForTimeout(300)

        const found = await audit(page)
        expect(found.inter, 'elements in Inter').toEqual([])
        expect(found.oldBlue.slice(0, 5), 'elements in the old blue').toEqual([])
        expect(found.lucide, 'Lucide icons').toBe(0)

        // Screenshot baselines are opt-in until they are committed: they must
        // be made on CI's Ubuntu Chromium, so run once with
        // `VISUAL=1 npx playwright test designSystem --update-snapshots`.
        if (process.env.VISUAL === '1') {
          await expect(page).toHaveScreenshot(`${role.toLowerCase()}-${p.name}.png`, {
            fullPage: false,
            animations: 'disabled',
            maxDiffPixelRatio: 0.01,
          })
        }
      })
    }
  })
}

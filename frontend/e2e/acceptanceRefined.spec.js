// The Acceptance app (UEP-82) against the fixture server: one village's full
// way back to ICT across the three people who move it, then the layout,
// keyboard, reduced motion and WCAG 2.2 AA of ICT results, CRA results,
// History, Fill by letter and My basket. Validation: validation.spec.js.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { AcceptanceServer } from './acceptanceFixtures.js'
import { CONTRACTOR, PM } from './fixtures.js'
import { signIn } from './mockApi.js'

const TEAM = { ...PM, id: 7, username: 'team', full_name: 'Sina Karimi', role: { name: 'CpgRolloutPM' } }
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const SIZES = [[1280, 585], [1366, 768], [1536, 730], [1920, 1080], [2560, 1440]]

const card = (page) => page.locator('.wk-work > .wk-card').last()
const heading = (page, name) => page.getByRole('heading', { level: 1, name })

async function axe(page) {
  await page.waitForTimeout(800)
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze()
  return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`)
}

async function settled(page, path, user = PM, options) {
  await signIn(page, user, options)
  await page.goto(path)
  await expect(page.locator('.wk-work')).toBeVisible()
  await page.waitForLoadState('networkidle')
}

async function fillLetter(form, number) {
  await form.getByLabel('Letter number').fill(number)
  await form.getByRole('textbox', { name: 'Letter date' }).fill('1405/09/10')
  await form.getByLabel('Comment').fill(`Result of letter ${number}`)
}

test('a village goes the whole way: rejected, recovered, sent back, recovered, approved, filed, confirmed', async ({ browser }) => {
  test.setTimeout(60000)
  const acceptance = new AcceptanceServer()
  const open = async (user) => {
    const page = await (await browser.newContext()).newPage()
    await signIn(page, user, { acceptance })
    return page
  }
  const [pm, team, contractor] = await Promise.all([PM, TEAM, CONTRACTOR].map(open))
  const code = '2316000'

  await test.step('the PM files a rejection; its reason brings the owner', async () => {
    await pm.goto('/filing/ict?bucket=not_filled&village=100')
    const form = card(pm)
    await form.getByRole('button', { name: 'All approved' }).click()
    await form.getByRole('button', { name: '4G rejected' }).click()
    await form.getByRole('button', { name: /^Why rejected/ }).click()
    await pm.getByRole('option', { name: 'Down Site' }).click()
    await expect(form.getByRole('combobox', { name: 'Owner' }).or(form.getByRole('button', { name: /Owner/ })).first()).toContainText('CPG Project')
    await fillLetter(form, '5511')
    await form.getByRole('button', { name: 'Submit and next' }).click()
    await expect(pm.locator('.wk-toast')).toContainText('CPG Project')
  })

  const recover = async (words) => {
    await team.goto('/acceptance/basket?village=100')
    const form = card(team)
    await expect(form).toContainText(code)
    await form.getByRole('button', { name: 'Recovered' }).click()
    await expect(form.getByText('Write what was fixed.').first()).toBeVisible()
    await form.getByLabel('Comment').fill(words)
    await form.getByRole('button', { name: 'Recovered' }).click()
    await expect(team.locator('.wk-rows')).not.toContainText(code)
  }
  const checkRow = async () => {
    await pm.goto('/validation/ict')
    await pm.locator('.av-check', { hasText: code }).click()
    await expect(pm.locator('.wk-foot')).toContainText(`Village ${code}`)
    return pm.locator('.wk-foot')
  }

  await test.step('the owner recovers it, and the PM sends it back', async () => {
    await recover('Power is back')
    await (await checkRow()).getByRole('button', { name: 'Send back' }).click()
    await pm.getByRole('button', { name: /Why do they go back/ }).or(pm.getByRole('combobox', { name: /Why do they go back/ })).first().click()
    await pm.getByRole('option', { name: 'Proof is missing' }).click()
    await pm.getByRole('button', { name: 'Send back 1 village' }).click()
    await expect.poll(() => acceptance.sent.at(-1).body, { timeout: 12000 }).toMatchObject({ decision: 'return', reason: 'Proof is missing' })
  })

  await test.step('the owner sees why, recovers it again, and the PM approves', async () => {
    await team.goto('/acceptance/basket?village=100')
    await expect(card(team)).toContainText('Proof is missing')
    await recover('Alarm log added')
    await (await checkRow()).getByRole('button', { name: 'Approve 1 village' }).click()
    await expect.poll(() => acceptance.sent.at(-1).body, { timeout: 12000 }).toMatchObject({ decision: 'approve' })
  })

  await test.step('it is with the contractor again, who files a new letter', async () => {
    await contractor.goto('/filing/ict?village=100')
    const form = card(contractor)
    await expect(form).toContainText(code)
    await expect(form.getByText('Approved before', { exact: true })).toHaveCount(2)
    await form.getByRole('button', { name: '4G approved' }).click()
    await fillLetter(form, '6622')
    await form.getByRole('button', { name: 'Submit and next' }).click()
    await expect(contractor.locator('.wk-toast')).toContainText('MTN')
  })

  await test.step('the PM confirms the letter and the village is done', async () => {
    await pm.goto('/validation/ict')
    await pm.getByRole('button', { name: /Letter 6622/ }).click()
    await pm.getByRole('button', { name: 'Confirm 1 village' }).click()
    await expect.poll(() => acceptance.cases.ICT[0].state, { timeout: 12000 }).toBe('approved')
    await pm.goto('/filing/ict')
    await expect(pm.locator('.wk-rows')).toBeVisible()
    await expect(pm.locator('.wk-rows')).not.toContainText(code)
  })
})

test('Fill by letter keeps a refused line with its reason and asks why each village is rejected', async ({ page }) => {
  const acceptance = new AcceptanceServer()
  await settled(page, '/filing/ict/letter', PM, { acceptance })
  const box = page.getByRole('combobox', { name: 'Villages in the letter' })
  await box.evaluate((el) => {
    const data = new DataTransfer()
    data.setData('text', 'Site\tVillage\nS1100\t2316000\nS1101-2316002\nS9999-1')
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  })
  await expect(page.getByRole('heading', { name: '2 villages' })).toBeVisible()
  await expect(page.locator('.av-refused')).toContainText('not found')
  await page.getByRole('group', { name: '2316000 4G' }).getByRole('button', { name: '4G rejected' }).click()
  await fillLetter(page.locator('.av-letter-form'), '7001')
  await page.getByRole('button', { name: 'Submit 2 villages' }).click()
  await expect(page.locator('.wk-foot')).toContainText('needs a reason and a comment')
  await page.locator('.av-why-line .wk-pick').click()
  await page.getByRole('option', { name: /Coverage/ }).click()
  await page.getByRole('button', { name: 'Add a comment, needed, 2316000' }).click()
  await page.getByRole('textbox', { name: `Comment on ${acceptance.cases.ICT[0].village_name}` }).fill('4G is too far')
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('button', { name: 'Change the comment, 2316000' })).toBeFocused()
  await page.getByRole('button', { name: 'Submit 2 villages' }).click()
  await expect(page.getByRole('heading', { name: /is submitted/ })).toBeFocused()
  expect(acceptance.sent.at(-1).body.items).toEqual([
    expect.objectContaining({ village_id: 100, category: 'ict_coverage', owner: 'NwgPlanning', comment: '4G is too far' }),
    expect.objectContaining({ village_id: 102, category: null }),
  ])
})

test('typed work is asked about before another village opens', async ({ page }) => {
  await settled(page, '/filing/ict?village=100')
  await card(page).getByLabel('Comment').fill('Half a thought')
  await page.getByRole('button', { name: 'Next village' }).click()
  const ask = page.getByRole('alertdialog')
  await expect(ask).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(card(page).getByLabel('Comment')).toHaveValue('Half a thought')
})

test('the keyboard moves through the list and sends the form', async ({ page }) => {
  const acceptance = new AcceptanceServer()
  await settled(page, '/filing/ict?village=100', PM, { acceptance })
  await page.keyboard.press('ArrowDown')
  await expect(card(page)).toContainText('2316001')
  await card(page).getByLabel('Comment').fill('Called the office')
  await page.keyboard.press('Control+Enter')
  await expect.poll(() => acceptance.sent.at(-1)?.body).toMatchObject({ choice: 'comment', village_ids: [101] })
})

// ---- Layout ----
const PAGES = [
  ['ICT results', '/filing/ict', PM], ['ICT results', '/filing/ict?village=100', PM], ['CRA results', '/filing/cra', CONTRACTOR], ['ICT results', '/filing/ict?view=history', PM],
  ['Fill by letter', '/filing/ict/letter', PM], ['My basket', '/acceptance/basket', TEAM],
]
for (const [width, height] of SIZES) {
  test.describe(`${width}x${height}`, () => {
    test.use({ viewport: { width, height } })
    for (const [title, path, user] of PAGES) {
      test(`${path} fits as ${user.role.name}`, async ({ page }) => {
        await settled(page, path, user)
        await expect(heading(page, title)).toBeVisible()
        const over = await page.evaluate(() => {
          const wide = [document.scrollingElement, ...document.querySelectorAll('.ik-stage, .wk-rows, .wk-body')]
            .filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className)
          // Buttons, headings of columns and statuses are never cut.
          const cut = [...document.querySelectorAll('.wk-work button:not(.wk-two), .wk-work th, .wk-state, .av-techs, .wk-foot p')]
            .filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline').map((el) => `${el.className} ${el.textContent}`)
          return { page: document.scrollingElement.scrollHeight - window.innerHeight, wide, cut }
        })
        expect(over.page).toBeLessThanOrEqual(0)
        expect(over.wide).toEqual([])
        expect(over.cut).toEqual([])
        // MTN reads the list first; a village opens beside it.
        const list = page.locator('.wk-work.is-list-only')
        await expect(await list.count() ? list : page.locator('.wk-foot button').last().or(page.locator('.av-open-letter'))).toBeInViewport()
      })
    }
  })
}

test('reduced motion turns the motion off', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await settled(page, '/filing/ict?village=100')
  await card(page).getByRole('button', { name: 'All approved' }).click()
  await card(page).getByRole('button', { name: '4G rejected' }).click()
  const names = await page.locator('.wk-work > .ik-card, .wk-enter').evaluateAll((els) => els.map((el) => getComputedStyle(el).animationName))
  expect(names.length).toBeGreaterThan(2)
  expect(new Set(names)).toEqual(new Set(['none']))
})

// ---- WCAG 2.2 AA ----
test.describe('axe', () => {
  test.use({ viewport: { width: 1536, height: 730 } })

  for (const [path, user] of [['/filing/ict', PM], ['/filing/ict?village=100', PM], ['/filing/cra?bucket=rejected', CONTRACTOR], ['/acceptance/basket', TEAM]]) {
    test(`${path} as ${user.role.name}`, async ({ page }) => {
      await settled(page, path, user)
      expect(await axe(page)).toEqual([])
    })
  }

  test('a rejection with every error, the calendar and a refused file', async ({ page }) => {
    await settled(page, '/filing/ict?village=100')
    const form = card(page)
    await form.getByRole('button', { name: 'All approved' }).click()
    await form.getByRole('button', { name: '4G rejected' }).click()
    await form.getByRole('button', { name: 'Submit and next' }).click()
    await expect(form.getByText('Pick a reason.')).toBeVisible()
    expect(await axe(page)).toEqual([])
    await form.locator('input[type=file]').last().setInputFiles({ name: 'notes.docx', mimeType: 'application/octet-stream', buffer: Buffer.from('PK') })
    await expect(form.locator('.wk-file.is-error')).toBeVisible()
    await form.getByRole('button', { name: 'Letter date: open the calendar' }).click()
    await expect(page.getByRole('dialog', { name: 'Letter date' })).toBeInViewport()
    expect(await axe(page)).toEqual([])
  })

  test('the question about a partial result', async ({ page }) => {
    await settled(page, '/filing/ict?village=100')
    const form = card(page)
    await form.getByRole('button', { name: '2G approved' }).click()
    await fillLetter(form, '9870')
    await form.getByRole('button', { name: 'Submit and next' }).click()
    await expect(page.getByRole('alertdialog', { name: 'Submit a part of the result?' })).toBeVisible()
    expect(await axe(page)).toEqual([])
  })

  test('the history of a village, a filing and its letter', async ({ page }) => {
    await settled(page, '/filing/ict?village=101')
    await card(page).getByRole('button', { name: 'Approval journey' }).click()
    await expect(page.locator('.av-journey')).toBeVisible()
    expect(await axe(page)).toEqual([])
    await page.goto('/filing/ict?view=history')
    await page.getByRole('button', { name: 'Open the letter' }).click()
    await page.getByRole('button', { name: 'Excel' }).click()
    await expect(page.locator('.lf-sheet tr.is-hit')).toBeVisible()
    expect(await axe(page)).toEqual([])
  })

  test('Fill by letter with a rejected village and the suggestions', async ({ page }) => {
    await settled(page, '/filing/ict/letter')
    const box = page.getByRole('combobox', { name: 'Villages in the letter' })
    await box.fill('S1100')
    expect(await axe(page)).toEqual([])
    await page.getByRole('option', { name: /all 2 villages/ }).click()
    await page.getByRole('button', { name: '4G rejected' }).first().click()
    await box.press('Escape')
    expect(await axe(page)).toEqual([])
    await page.getByRole('button', { name: /^Add a comment, needed/ }).first().click()
    expect(await axe(page)).toEqual([])
  })

  test('correcting a confirmed result, with every error', async ({ page }) => {
    const acceptance = new AcceptanceServer()
    const [first] = acceptance.cases.ICT
    acceptance.update({
      authority: 'ICT', letter_no: '4711', letter_date: '2026-11-20', comment: '',
      items: [{ village_id: first.village_id, techs: { '2G': 'approved', '3G': 'approved', '4G': 'approved' }, category: null, owner: null }],
    }, PM)
    await settled(page, `/filing/ict?view=history&month=all&filing=${first.past[0].submission_id}`, PM, { acceptance })
    expect(await axe(page)).toEqual([])
    await page.getByRole('button', { name: 'Correct this result' }).click()
    await page.getByRole('button', { name: '4G rejected' }).click()
    await page.getByRole('button', { name: 'Save correction' }).click()
    await expect(page.locator('.wk-foot')).toContainText('Fix 3 things')
    expect(await axe(page)).toEqual([])
  })
})

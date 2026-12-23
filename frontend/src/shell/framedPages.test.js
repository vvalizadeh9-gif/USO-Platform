import { describe, expect, it } from 'vitest'
import { framedPage, isFramedPage } from './framedPages'

describe('isFramedPage', () => {
  it.each([
    '/reports/drive-test', '/reports/acceptance', '/filing/ict', '/filing/cra', '/filing/cra/letter', '/validation/ict', '/acceptance/basket',
    '/admin', '/admin/people/7', '/rollout', '/drive-test/sites', '/my-fix-queue', '/admin/activity',
  ])('draws %s in the design system frame', (path) => expect(isFramedPage(path)).toBe(true))

  it.each(['/home', '/filing', '/filing/ict/letter/7', '/admin/province-owners'])(
    'leaves %s in the shell of its app', (path) => expect(isFramedPage(path)).toBe(false))

  it('gives Acceptance a side bar and Explorer none', () => {
    expect(framedPage('/filing/ict').sideBar).toBe(true)
    expect(framedPage('/explorer/sites/7').sideBar).toBe(false)
  })
})

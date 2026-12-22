import { describe, expect, it } from 'vitest'
import { isFramedPage } from './framedPages'

describe('isFramedPage', () => {
  it.each([
    '/reports/acceptance', '/filing/ict', '/filing/cra', '/filing/cra/letter', '/validation/ict', '/acceptance/basket',
  ])('draws %s in the design system frame', (path) => expect(isFramedPage(path)).toBe(true))

  it.each(['/home', '/reports/drive-test', '/filing', '/filing/ict/letter/7', '/explorer', '/admin'])(
    'leaves %s in the shell of its app', (path) => expect(isFramedPage(path)).toBe(false))
})

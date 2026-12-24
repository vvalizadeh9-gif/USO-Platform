import { useMediaQuery } from '../shell/useMediaQuery'

/** Below this width, or on a phone held on its side, UEP draws its phone
 * pages (UEP-93). The one place that says what a phone is. */
export const PHONE = '(max-width: 767px), (max-height: 480px) and (pointer: coarse)'

export const usePhone = () => useMediaQuery(PHONE)
export const isPhone = () => Boolean(globalThis.matchMedia?.(PHONE).matches)

/** 'ios' for iPhone and iPad, 'android' for everything else: only the bars,
 * the back arrow and the sheets are drawn differently.
 * @param {{ userAgent?: string, platform?: string, maxTouchPoints?: number }} nav */
export function phoneOs(nav = globalThis.navigator ?? {}) {
  if (/iPhone|iPad|iPod/.test(nav.userAgent ?? '')) return 'ios'
  // An iPad says it is a Mac, but a Mac has no touch screen.
  return nav.platform === 'MacIntel' && nav.maxTouchPoints > 1 ? 'ios' : 'android'
}

// The app-wide light / dark theme (UEP-47 §4). One store for every page:
// it follows the system until the user picks a theme, then remembers the
// pick. Applied as explicit body.light / body.dark classes -- never CSS
// light-dark() alone, which broke the light theme before.
import { useCallback, useLayoutEffect, useSyncExternalStore } from 'react'

export const THEME_KEY = 'uep-theme'
const LEGACY_KEY = 'uep-theme-dt' // the Drive Test dashboard's own key (UEP-45)
const DARK_QUERY = '(prefers-color-scheme: dark)'

const listeners = new Set()

function readStored() {
  try {
    const value = localStorage.getItem(THEME_KEY) ?? localStorage.getItem(LEGACY_KEY)
    return value === 'dark' || value === 'light' ? value : null
  } catch {
    return null
  }
}

function systemTheme() {
  return typeof window !== 'undefined' && window.matchMedia?.(DARK_QUERY).matches ? 'dark' : 'light'
}

/** The theme in force: the stored pick, else the system's. */
export function currentTheme() {
  return readStored() ?? systemTheme()
}

function emit() {
  listeners.forEach((fn) => fn())
}

function subscribe(fn) {
  listeners.add(fn)
  const media = typeof window !== 'undefined' ? window.matchMedia?.(DARK_QUERY) : null
  media?.addEventListener?.('change', fn)
  return () => {
    listeners.delete(fn)
    media?.removeEventListener?.('change', fn)
  }
}

/** Store an explicit pick. Storage may be blocked: the pick then lasts for
 * this page's lifetime only through the classes already applied. */
export function setTheme(theme) {
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch {
    // Storage blocked.
  }
  applyTheme(theme)
  emit()
}

export function applyTheme(theme) {
  const body = document.body
  body.classList.toggle('dark', theme === 'dark')
  body.classList.toggle('light', theme !== 'dark')
}

/** [theme, toggle]. Any component may read it; AppShell applies it. */
export function useTheme() {
  const theme = useSyncExternalStore(subscribe, currentTheme, () => 'light')
  const toggle = useCallback(() => setTheme(currentTheme() === 'dark' ? 'light' : 'dark'), [])
  return [theme, toggle]
}

/** Keep the body classes in step with the theme (AppShell, once). `forced`
 * wins on a page drawn in one theme only (Home is light, UEP-73); the user's
 * pick stays stored and returns as soon as it is null again. */
export function useApplyTheme(forced = null) {
  const [picked] = useTheme()
  const theme = forced ?? picked
  useLayoutEffect(() => applyTheme(theme), [theme])
  return theme
}

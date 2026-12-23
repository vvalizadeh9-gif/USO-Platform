import { createContext, useContext, useLayoutEffect } from 'react'

/**
 * What the shell hands every page header (UEP-47): the role's apps (for the
 * search), the breadcrumb from crumbsFor(), whether this is a phone, and a way to say "this page
 * draws its own PageHeader" so the shell draws a plain one only for pages
 * that have none yet.
 */
export const ShellContext = createContext({ apps: [], crumbs: [], phone: false, registerHeader: null, adminToday: { data: null, error: null, reload: () => {} } })

export const useShell = () => useContext(ShellContext)

/** A PageHeader announces itself while it is mounted. */
export function useRegisterHeader(skip = false) {
  const { registerHeader } = useShell()
  useLayoutEffect(() => {
    if (skip || !registerHeader) return undefined
    return registerHeader()
  }, [registerHeader, skip])
}

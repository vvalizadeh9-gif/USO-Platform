// Where a phone starts, and what its bottom bar holds (UEP-93). homeFor() of
// lib/roles.js still decides; a start page that is a work page or Admin is
// not on the phone, so the first tab the person may open takes its place.
import { FEATURE, isOffered } from '../lib/access'
import { homeFor } from '../lib/roles'
import { isPhone } from './phoneOs'
import { APPS } from '../shell/appRegistry'

const HOME_PAGES = ['/home', '/rollout']
const INSIGHTS = APPS.find((app) => app.id === 'insights')

/** The reports this person is offered, in the order of the side bar.
 * @returns {import('../shell/appRegistry').AppPage[]} */
export const reportsFor = (user) => INSIGHTS.pages.filter((page) => !page.computerOnly && isOffered(user, page.need))

/** @returns {{ id: string, name: string, to: string }[]} */
export function tabsFor(user) {
  const home = homeFor(user)
  return [
    HOME_PAGES.includes(home) && { id: 'home', name: 'Home', to: home },
    isOffered(user, FEATURE.EXPLORER) && { id: 'explorer', name: 'Explorer', to: '/explorer' },
    reportsFor(user).length > 0 && { id: 'insights', name: 'Insights', to: '/insights' },
  ].filter(Boolean)
}

/** A start page of the phone. Someone with none of the three (Admin) keeps
 * their own, which says that it is on the computer. */
export function phoneHomeFor(user) {
  const home = homeFor(user), tabs = tabsFor(user)
  const isHere = HOME_PAGES.includes(home) || home === '/explorer' || reportsFor(user).some((page) => page.route === home)
  return isHere || !tabs.length ? home : tabs[0].to
}

/** The address sign-in goes to: the role's own start page, never "/", whose
 * only job is to send on and which would be seen for a moment on the way.
 * Before the person's access has come, their own landing is not known yet. */
export function startPathFor(user) {
  if (!user?.access) return '/'
  return isPhone() ? phoneHomeFor(user) : homeFor(user)
}

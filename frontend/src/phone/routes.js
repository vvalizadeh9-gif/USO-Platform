// One route, two pages (UEP-93): the computer's or the phone's, each its own
// file, so neither loads the other's.
import { createElement } from 'react'
import { lazyPage } from '../lib/lazyPage'
import { phonePage } from './pageFiles'
import { usePhone } from './phoneOs'

const ComputerOnly = phonePage(() => import('./ComputerOnly'))

/** @returns {React.ComponentType} draws the page made for this screen */
export function bothPages(computer, phone) {
  const Computer = lazyPage(computer), Phone = phonePage(phone)
  return Object.assign(function Page(props) {
    return createElement(usePhone() ? Phone : Computer, props)
  }, { warm: computer })
}

/** A page for work: a phone says where to do it. */
export function computerPage(computer) {
  const Computer = lazyPage(computer)
  return Object.assign(function Page(props) {
    return createElement(usePhone() ? ComputerOnly : Computer, props)
  }, { warm: computer })
}

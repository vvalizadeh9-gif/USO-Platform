// The Drive test app under test: its pages behind their addresses, and the
// answers of the server from the fixtures the browser tests use too.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import axe from 'axe-core'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { forgetReasons } from '../lib/reasons'
import { ToastProvider } from '../context/ToastContext'
import * as D from '../../e2e/dtAppFixtures.js'
import * as ASG from '../../e2e/assignFixtures.js'
import * as FX from '../../e2e/fixFixtures.js'
import * as W from '../../e2e/workFixtures.js'

const LISTS = {
  '/drive-test/pipeline/summary': W.pipelineSummary,
  '/hc/contractors/load': W.contractorLoad,
  '/drive-test/contractors/load': W.contractorLoad,
  '/assignment-owner/name': ASG.ownerName,
  '/assignments/with-contractors': (url) => ASG.heldSites(new URL(url).searchParams.get('process')),
  '/hc/basket': W.hcBasket.slice(0, 40),
  '/hc/queues/dt-assignment': W.dtAssignment,
  '/hc/queues/remediations': W.remediations,
  '/hc/queues/remediations/history': FX.problemHistory,
  '/hc/my/fixes': FX.myFixes,
  '/hc/my/fixes/history': FX.teamHistory,
  '/assignments/drive-tests/mine': D.myBatches,
  '/assignments/drive-tests/repeat': FX.repeatTests,
  '/hc/batches': W.hcBatches,
  '/hc/assignments': W.hcAssignments,
  '/assignments/drive-tests': ASG.driveTestBatches,
  '/hc/results': W.hcResults,
  '/hc/my/assignments': W.myAssignments,
  '/search': () => ({ sites: [], villages: [], provinces: [], contractors: [], people: [] }),
  '/hc/sites/history': D.siteHistory,
  '/drive-test/tests': D.driveTests,
  '/drive-tests/my/queue': D.myQueue,
  '/reference/problem-categories': D.problemCategories,
  '/reasons/dt-send-back': W.pickerReasons('dt-send-back'),
  '/submissions/mine': D.mySubmissions,
}
const BY_SHAPE = [
  [/^\/hc\/assignments\/(\d+)$/, (url, id) => W.hcAssignmentDetail(Number(id))],
  [/^\/hc\/batches\/(\d+)$/, (url, id) => W.hcBatchDetail(Number(id))],
  [/^\/hc\/fixes\/\d+\/journey$/, () => FX.journey],
  [/^\/hc\/sites\/\d+\/card$/, D.siteCard],
  [/^\/hc\/sites\/\d+\/history$/, () => D.siteEvents],
]

/** The body of a GET. `own` replaces answers by path. */
export function answer(path, params, own = {}) {
  const url = `http://uep.test${path}?${new URLSearchParams(Object.entries(params ?? {}).filter(([, value]) => value !== undefined))}`
  if (path in own) return own[path]
  const found = LISTS[path]
  if (found) return typeof found === 'function' ? found(url) : found
  for (const [shape, body] of BY_SHAPE) {
    const match = shape.exec(path)
    if (match) return body(`http://uep.test${path}`, match[1])
  }
  return []
}

/** Lets a mocked client answer from the fixtures. An Error in `own` is thrown. */
export function serve(api, own) {
  api.get.mockImplementation(async (path, config) => {
    const data = answer(path, config?.params, own)
    if (data instanceof Error) throw data
    return { data }
  })
  api.post.mockResolvedValue({ data: {} })
}

const Place = () => {
  const { pathname, search } = useLocation()
  return <output data-testid="place">{pathname + search}</output>
}

/** @param {string} address @param {Record<string, React.ReactNode>} pages path -> page */
export async function open(address, pages) {
  document.documentElement.dataset.uepMotion = 'reduce' // rows leave at once
  forgetReasons()
  const view = render(
    <MemoryRouter initialEntries={[address]}>
      <ToastProvider>
        <main><Routes>{Object.entries(pages).map(([path, page]) => <Route key={path} path={path} element={page} />)}</Routes></main>
      </ToastProvider>
      <Place />
    </MemoryRouter>,
  )
  await act(async () => {})
  return view
}

export const place = () => screen.getByTestId('place').textContent
export const list = () => screen.getByRole('table')
/** The rows of the list, without its header. */
export const rows = () => within(list()).getAllByRole('row').slice(1)
/** The column names, without the units beside them. */
export const headers = () => within(list()).getAllByRole('columnheader').map((th) => (th.querySelector('button') ?? th).firstChild?.textContent.trim()).filter(Boolean)
/** Site codes in the order they are listed. */
export const codes = () => rows().map((row) => row.querySelector('.dta-code').textContent)
export const card = (name) => within(screen.getByRole('region', { name }))
/** An answer that refuses, with the server's words. */
export const refusal = (status, detail) => Object.assign(new Error(detail), { response: { status, data: { detail } } })

/** Presses a button, by its name or itself, and lets the page finish: the
 * answer, the row that leaves, the list read again. */
export async function press(target) {
  fireEvent.click(target instanceof Element ? target : screen.getByRole('button', { name: target }))
  await act(() => new Promise((done) => { setTimeout(done, 5) }))
}
export const type = (name, value) => fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } })
/** The message of the last decision, in the top bar. */
export const said = () => document.querySelector('.wk-toast')?.textContent
/** Path and body of every POST. */
export const posts = (api) => api.post.mock.calls.map(([path, body]) => [path, body])

/** What axe finds, one line each; '' when it finds nothing. Colours are
 * checked in a browser. */
export async function accessibilityProblems() {
  const { violations } = await axe.run(document.body, { rules: { region: { enabled: false }, 'color-contrast': { enabled: false } } })
  return violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 160)}`).join('\n')
}

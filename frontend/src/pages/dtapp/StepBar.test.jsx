// The steps at the top of the staff pages of the Drive test app (UEP-96).
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import { APPS } from '../../shell/appRegistry'
import { ShellContext } from '../../shell/shellContext'
import StepBar from './StepBar'

const app = APPS.find((a) => a.id === 'drive-test')
const draw = (address, pages) => render(
  <MemoryRouter initialEntries={[address]}>
    <ShellContext.Provider value={{ apps: [{ ...app, pages: app.pages.filter((p) => pages.includes(p.id)) }] }}><StepBar /></ShellContext.Provider>
  </MemoryRouter>,
)
const STAFF = ['hc-assign', 'hc-checks', 'dt-assign', 'dt-tests', 'submissions', 'remediation', 'history']

it('leads to every step a site goes through, and marks this one', () => {
  draw('/health-check?tab=checks', STAFF)
  expect(screen.getAllByRole('link').map((link) => link.textContent))
    .toEqual(['HC', 'HC review', 'Assignment', 'DT review', 'Submissions', 'Problematic', 'History'])
  expect(screen.getByRole('link', { current: 'page' })).toHaveTextContent('HC review')
})

it('shows only the pages of the person, and nothing for a single one', () => {
  draw('/drive-test?tab=tests', ['dt-tests', 'history'])
  expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(['DT review', 'History'])
  draw('/drive-test?tab=history', ['history'])
  expect(screen.getAllByRole('navigation')).toHaveLength(1)
})

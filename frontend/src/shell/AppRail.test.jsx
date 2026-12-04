// UEP-31 §1.2: the four pipeline steps show no rail count (the strip shows it);
// Remediation and Submissions keep theirs, and Home's counts are unchanged.
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import AppRail from './AppRail'
import { appCount, appsFor } from './appRegistry'
import { userWithAccess } from '../test/seededAccess'

const COUNTS = { hc_assign: 48, hc_review: 12, dt_assign: 38, dt_review: 7, hc_reroutes: 3, submit_to_ict: 9 }

describe('the Drive test rail', () => {
  it('hides the counts the flow strip already shows', () => {
    const app = appsFor(userWithAccess({ role: { name: 'PM' } })).find((a) => a.id === 'drive-test')
    render(<MemoryRouter><AppRail app={app} activePage={app.pages[1]} counts={COUNTS} /></MemoryRouter>)
    for (const n of ['48', '12', '38', '7']) expect(screen.queryByText(n)).toBeNull()
    expect(screen.getByRole('link', { name: /Remediation/ })).toHaveTextContent('3')
    expect(screen.getByRole('link', { name: /Submissions/ })).toHaveTextContent('9')
    // Home still adds every queue up.
    expect(appCount(app, COUNTS)).toBe(48 + 12 + 38 + 7 + 3 + 9)
  })
})

// UEP-37: the Filing badge is the contractors' work, so staff see it grey.
describe('the Acceptance rail', () => {
  const badge = (role, counts) => {
    const app = appsFor(userWithAccess({ role: { name: role } })).find((a) => a.id === 'acceptance')
    render(<MemoryRouter><AppRail app={app} activePage={app.pages[0]} counts={counts}
      late={counts} /></MemoryRouter>)
    return (name) => screen.getByRole('link', { name }).querySelector('.uep-rail-count')
  }

  it.each(['PM', 'Coordinator'])('greys Filing but not Validation for %s', (role) => {
    const count = badge(role, { ict_pending: 4, cra_pending: 6, ict_to_validate: 2 })
    expect(count(/ICT filing/)).toHaveTextContent('4')
    expect(count(/ICT filing/)).toHaveClass('is-muted')
    expect(count(/ICT filing/)).not.toHaveClass('is-late')
    expect(count(/CRA filing/)).toHaveClass('is-muted')
    expect(count(/ICT validation/)).not.toHaveClass('is-muted')
  })

  it('keeps a contractor’s Filing badge normal', () => {
    const count = badge('Contractor', { ict_case_filing: 3 })
    expect(count(/ICT filing/)).toHaveTextContent('3')
    expect(count(/ICT filing/)).not.toHaveClass('is-muted')
  })
})

// Ranking (UEP-44): the board plays, pauses and jumps; the points panel is
// editable for the PM and read-only for everyone else; the URL carries the
// view; a row opens exactly the list its number counted, and Excel asks for
// the same query.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../context/ToastContext'
import { drillPayload, rankingPayload } from './rankingFixture'

vi.mock('../../../api/client', () => ({ default: { get: vi.fn(), put: vi.fn() } }))
vi.mock('../CoverageMap.jsx', () => ({ default: () => <div>coverage map</div> }))
const saveBlob = vi.hoisted(() => vi.fn())
vi.mock('../../../lib/download', async (original) => ({ ...(await original()), saveBlob }))

const authUser = vi.hoisted(() => ({ current: { role: { name: 'PM' }, full_name: 'Pat PM' } }))
vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => globalThis.withSeededAccess({ user: authUser.current }),
}))

const api = (await import('../../../api/client')).default
const RolesPerformance = (await import('./RolesPerformance.jsx')).default

function Where() {
  const location = useLocation()
  return <output data-testid="where">{location.pathname + location.search}</output>
}

function respond(payload) {
  api.get.mockImplementation((path, config) => {
    if (path === '/kpi/ranking') return Promise.resolve({ data: payload })
    if (path === '/kpi/ranking/drill') return Promise.resolve({ data: drillPayload(config?.params) })
    if (path.endsWith('.xlsx')) return Promise.resolve({ data: new Blob(['x']), headers: {} })
    return Promise.resolve({ data: { options: {}, past: {}, labels: {}, selectable: false } })
  })
  api.put.mockImplementation((_path, body) => Promise.resolve({
    data: { rules: payload.rules.map((r) => body.rules.find((b) => b.item_key === r.item_key) ?? r) },
  }))
}

async function renderAt(path, role = 'PM', payload = rankingPayload()) {
  authUser.current = { role: { name: role }, full_name: 'Pat Person' }
  respond(payload)
  const view = render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/reports/kpi/:tab" element={<><RolesPerformance /><Where /></>} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  )
  await screen.findByRole('button', { name: 'W1' })
  return view
}

const where = () => screen.getByTestId('where').textContent
const status = (group) => within(screen.getByRole('region', { name: group })).getByText(/Live|Paused/).textContent

// The suite answers "reduced motion" by default (src/test/setup.js); the board is
// tested with full motion, and the reduced path through the data attribute.
const realMatchMedia = window.matchMedia
beforeEach(() => {
  window.matchMedia = (query) => ({ ...realMatchMedia(query), matches: false })
  api.get.mockReset()
  api.put.mockReset()
  saveBlob.mockReset()
  delete document.documentElement.dataset.uepMotion
})
afterEach(() => {
  window.matchMedia = realMatchMedia
  vi.useRealTimers()
  delete document.documentElement.dataset.uepMotion
})

describe('playback', () => {
  it('plays from the first step at 1.8 s a step, then offers Replay', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await renderAt('/reports/kpi/ranking')
    expect(status('Contractors')).toBe('Live · W1')
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(1800) })
    expect(status('Contractors')).toBe('Live · W2')
    await act(async () => { await vi.advanceTimersByTimeAsync(1800) })
    expect(status('Contractors')).toBe('Paused · W3')
    expect(screen.getByRole('button', { name: 'Replay' })).toBeInTheDocument()
  })

  it('pauses on Pause, and the ticker stops with the board', async () => {
    await renderAt('/reports/kpi/ranking')
    const track = () => document.querySelector('.rk-ticker-track')
    expect(track()).toHaveAttribute('data-running')
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    expect(status('Contractors')).toBe('Paused · W1')
    expect(track()).not.toHaveAttribute('data-running')
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    expect(track()).toHaveAttribute('data-running')
  })

  it('stops the ticker on hover and on focus', async () => {
    await renderAt('/reports/kpi/ranking')
    const view = screen.getAllByRole('group', { name: 'Latest moves' })[0]
    fireEvent.mouseEnter(view)
    expect(document.querySelector('.rk-ticker-track')).not.toHaveAttribute('data-running')
    fireEvent.mouseLeave(view)
    fireEvent.focus(view)
    expect(document.querySelector('.rk-ticker-track')).not.toHaveAttribute('data-running')
  })

  it('jumps to a step and pauses; the step button carries its dates', async () => {
    await renderAt('/reports/kpi/ranking')
    const w3 = screen.getByRole('button', { name: 'W3' })
    expect(w3).toHaveAttribute('title', '17 Oct – 23 Oct 2026')
    fireEvent.click(w3)
    expect(status('Contractors')).toBe('Paused · W3')
    expect(w3).toHaveAttribute('aria-pressed', 'true')
    expect(where()).toContain('step=2')
  })

  it('with reduced motion plays nothing, opens on the last step and animates nothing', async () => {
    document.documentElement.dataset.uepMotion = 'reduce'
    await renderAt('/reports/kpi/ranking')
    expect(status('Contractors')).toBe('Paused · W3')
    expect(screen.getByRole('button', { name: 'Replay' })).toBeInTheDocument()
    expect(document.querySelector('[data-flip]')).toBeNull()
    expect(document.querySelector('.rk-ticker-track')).toHaveAttribute('data-still')
    expect(document.querySelector('.rk-ticker-track')).not.toHaveAttribute('data-running')
  })
})

describe('the board', () => {
  it('shows each group with its own people, ranked, as one spoken number a row', async () => {
    await renderAt('/reports/kpi/ranking?step=2')
    const contractors = screen.getByRole('region', { name: 'Contractors' })
    expect(within(contractors).getByText('Total 51 pts')).toBeInTheDocument()
    expect(within(contractors).getByRole('button', { name: 'Rank 1, Contractor A, 27 points, no change' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Coordinators' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Regional managers' })).toBeInTheDocument()
    expect(document.querySelectorAll('.rk-tiles[aria-hidden="true"]').length).toBeGreaterThan(0)
  })

  it('recomputes the points and shows Move after the PM edits one', async () => {
    await renderAt('/reports/kpi/ranking?step=2')
    const group = screen.getByRole('region', { name: 'Contractors' })
    fireEvent.click(screen.getByRole('button', { name: 'More points for ICT' }))
    await waitFor(() => expect(api.put).toHaveBeenCalled())
    expect(api.put).toHaveBeenLastCalledWith('/kpi/ranking/rules', {
      rules: [{ item_key: 'ict', points: 3, enabled: true }],
    })
    expect(within(group).getByRole('button', { name: /^Rank 1, Contractor B, .*up 1$/ })).toBeInTheDocument()
    expect(within(group).getByRole('button', { name: /^Rank 2, Contractor A, .*down 1$/ })).toBeInTheDocument()
  })

  it('switches an item off with its tick box', async () => {
    await renderAt('/reports/kpi/ranking?step=2')
    const tick = screen.getByRole('button', { name: 'Stop counting DT done' })
    expect(tick).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(tick)
    await waitFor(() => expect(api.put).toHaveBeenCalled())
    expect(api.put.mock.calls[0][1].rules[0]).toEqual({ item_key: 'dt', points: 1, enabled: false })
  })

  it('is read-only for a contractor: the panel is disabled and nothing is saved', async () => {
    await renderAt('/reports/kpi/ranking?step=2', 'Contractor', rankingPayload({ can_edit_rules: false }))
    expect(screen.getByRole('button', { name: 'More points for ICT' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Fewer points for ICT' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Stop counting DT done' })).toBeDisabled()
    expect(screen.getByRole('region', { name: 'Contractors' })).toBeInTheDocument()
    expect(api.put).not.toHaveBeenCalled()
  })

  it('announces a changed leader once, when a step finishes, and nothing else', async () => {
    await renderAt('/reports/kpi/ranking?step=0')
    const live = document.querySelector('.rk-sr')
    expect(live).toHaveTextContent('')
    fireEvent.click(screen.getByRole('button', { name: 'W3' }))
    expect(live).toHaveTextContent('Manager 1 now leads regional managers.')
    fireEvent.click(screen.getByRole('button', { name: 'Fewer points for DT done' }))
    expect(live).toHaveTextContent('')
  })
})

describe('Approvals and the URL', () => {
  it('reads mode, technology, show and step from the URL', async () => {
    await renderAt('/reports/kpi/ranking?mode=approvals&tech=ict&show=remaining&step=2')
    expect(screen.getByRole('button', { name: 'Approvals' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'ICT' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Remaining' })).toHaveAttribute('aria-pressed', 'true')
    expect(status('Contractors')).toBe('Paused · W3')
    const group = screen.getByRole('region', { name: 'Contractors' })
    expect(within(group).getByText('Remaining ICT · 14 villages')).toBeInTheDocument()
    // Fewest first: Contractor D has nothing left.
    expect(within(group).getByRole('button', { name: /^Rank 1, Contractor D, 0 villages/ })).toBeInTheDocument()
  })

  it('writes a change to the URL, and keeps plain defaults out of it', async () => {
    await renderAt('/reports/kpi/ranking?step=2')
    fireEvent.click(screen.getByRole('button', { name: 'Approvals' }))
    expect(where()).toContain('mode=approvals')
    fireEvent.click(screen.getByRole('button', { name: 'CRA' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remaining' }))
    expect(where()).toContain('tech=cra')
    expect(where()).toContain('show=remaining')
    fireEvent.click(screen.getByRole('button', { name: 'Points' }))
    expect(where()).not.toContain('mode=')
    expect(where()).not.toContain('tech=')
  })

  it('asks for a custom period and shows its dates on the chip', async () => {
    await renderAt('/reports/kpi/ranking?step=2')
    expect(screen.getByRole('button', { name: /3 Oct – 23 Oct 2026/ })).toBeInTheDocument()
    expect(calls('/kpi/ranking')[0][1].params).toEqual({})
    fireEvent.click(screen.getByRole('button', { name: /3 Oct – 23 Oct 2026/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }))
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-10-05' } })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-10-20' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    await waitFor(() => expect(where()).toContain('from=2026-10-05&to=2026-10-20'))
    await waitFor(() => expect(calls('/kpi/ranking').at(-1)[1].params).toEqual({ from: '2026-10-05', to: '2026-10-20' }))
  })
})

const calls = (path) => api.get.mock.calls.filter(([p]) => p === path)

describe('drill', () => {
  it('opens the list a row counted, and Excel asks for the same query', async () => {
    await renderAt('/reports/kpi/ranking?step=2')
    fireEvent.click(screen.getByRole('button', { name: /^Rank 1, Contractor A/ }))
    const panel = await screen.findByRole('dialog')
    await within(panel).findByText('2 villages')
    const query = { group: 'contractor', person: 'Contractor A', step: 2, mode: 'points' }
    expect(calls('/kpi/ranking/drill').at(-1)[1].params).toEqual(query)
    fireEvent.click(within(panel).getByRole('button', { name: /excel/i }))
    await waitFor(() => expect(saveBlob).toHaveBeenCalled())
    const sheet = api.get.mock.calls.find(([p]) => p === '/kpi/ranking/drill.xlsx')
    expect(sheet[1].params).toEqual(query)
  })
})

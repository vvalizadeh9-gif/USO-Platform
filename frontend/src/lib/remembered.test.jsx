// The three kinds of page hook show a read made before at once, and still ask.
import { renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useLoad as useListLoad } from '../pages/dtapp/useLoad'
import { useFetch } from '../pages/drivetest/dashboard/hooks'
import { useRpData } from '../pages/insights/shared/hooks'
import { useLoad } from '../components/useLoad'

const api = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('../api/client', () => ({ default: api }))

const answers = (data) => api.get.mockResolvedValue({ data })
const never = () => new Promise(() => {})

describe.each([
  ['useFetch', () => useFetch('/figures', { year: 1405 })],
  ['useRpData', () => useRpData('/region', {})],
  ['the Drive test lists', () => useListLoad(() => api.get('/list').then((r) => r.data), 'a', { memo: 'test:list' })],
  ['the Acceptance lists', () => useLoad(readAcceptance, 'test:acceptance')],
])('%s', (_name, hook) => {
  it('opens with the last answer while the new one is on its way', async () => {
    answers({ n: 1 })
    const first = renderHook(hook)
    await waitFor(() => expect(first.result.current.data).toEqual({ n: 1 }))
    first.unmount()

    api.get.mockClear()
    api.get.mockImplementation(never)
    const again = renderHook(hook)
    expect(again.result.current.data).toEqual({ n: 1 })
    expect(api.get).toHaveBeenCalled()
  })

  it('takes the new answer when it comes', async () => {
    answers({ n: 1 })
    const first = renderHook(hook)
    await waitFor(() => expect(first.result.current.data).toEqual({ n: 1 }))
    first.unmount()

    answers({ n: 2 })
    const again = renderHook(hook)
    await waitFor(() => expect(again.result.current.data).toEqual({ n: 2 }))
  })
})

// One function for every render: useLoad reads again when it changes.
function readAcceptance() {
  return api.get('/acceptance').then((r) => r.data)
}

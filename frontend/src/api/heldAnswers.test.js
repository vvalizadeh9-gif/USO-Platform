import axios from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { connection } from './connection'

const phone = vi.hoisted(() => ({ is: true }))
vi.mock('../phone/phoneOs', () => ({ isPhone: () => phone.is }))
const { forgetAnswers, heldCount, holdAnswers, troubleOf } = await import('./heldAnswers')

let answer
function client() {
  const api = axios.create({ adapter: (config) => answer(config) })
  holdAnswers(api)
  return api
}
const ok = (data) => async (config) => ({ data, status: 200, statusText: 'OK', headers: {}, config })
const noNetwork = async (config) => { throw new axios.AxiosError('Network Error', 'ERR_NETWORK', config) }
const refused = (status) => async (config) => { throw new axios.AxiosError('No', 'ERR_BAD', config, {}, { status, data: {}, config }) }

beforeEach(() => {
  phone.is = true
  forgetAnswers()
})

describe('the answers a phone keeps', () => {
  it('gives the last one when nothing comes back', async () => {
    const api = client()
    answer = ok({ n: 1 })
    await api.get('/kpi/status', { params: { scope: 'all' } })
    answer = noNetwork
    expect((await api.get('/kpi/status', { params: { scope: 'all' } })).data).toEqual({ n: 1 })
    expect(connection.get().trouble).toBe('offline')
    expect(connection.get().at).toBeGreaterThan(0)
    await expect(api.get('/kpi/status', { params: { scope: 'other' } })).rejects.toThrow()
  })

  it('keeps the newest sixty', async () => {
    const api = client()
    answer = ok({})
    for (let i = 0; i < 70; i += 1) await api.get(`/site/${i}`)
    expect(heldCount()).toBe(60)
    answer = noNetwork
    await expect(api.get('/site/0')).rejects.toThrow()
    await expect(api.get('/site/69')).resolves.toBeTruthy()
  })

  it('never keeps a file, a write, or who somebody is', async () => {
    const api = client()
    answer = ok({})
    await api.get('/kpi/status.xlsx', { responseType: 'blob' })
    await api.post('/drive-test/start', {})
    await api.get('/auth/me')
    await api.get('/me/access')
    expect(heldCount()).toBe(0)
  })

  it('is emptied, and an answer on its way then is not kept', async () => {
    const api = client()
    answer = ok({})
    await api.get('/a')
    let give
    answer = (config) => new Promise((resolve) => { give = () => resolve({ data: {}, status: 200, headers: {}, config }) })
    const late = api.get('/b')
    await vi.waitFor(() => expect(give).toBeTypeOf('function'))
    forgetAnswers()
    give()
    await late
    expect(heldCount()).toBe(0)
  })

  it('passes on what UEP explains, and drops what is now refused', async () => {
    const api = client()
    answer = ok({})
    await api.get('/a')
    answer = refused(403)
    await expect(api.get('/a')).rejects.toMatchObject({ response: { status: 403 } })
    expect(heldCount()).toBe(0)
    expect(connection.get().trouble).toBeNull()
  })

  it('writes nothing to the phone', async () => {
    const write = vi.spyOn(Storage.prototype, 'setItem')
    answer = ok({ secret: 1 })
    await client().get('/a')
    expect(write).not.toHaveBeenCalled()
    write.mockRestore()
  })

  it('does nothing on a computer', async () => {
    phone.is = false
    const api = client()
    answer = ok({})
    await api.get('/a')
    expect(heldCount()).toBe(0)
  })
})

it('tells no connection from a UEP that does not answer', () => {
  expect(troubleOf({ code: 'ERR_NETWORK' })).toBe('offline')
  expect(troubleOf({ code: 'ECONNABORTED' })).toBe('silent')
  expect(troubleOf({ response: { status: 502 } })).toBe('silent')
  expect(troubleOf({ response: { status: 409 } })).toBeNull()
})

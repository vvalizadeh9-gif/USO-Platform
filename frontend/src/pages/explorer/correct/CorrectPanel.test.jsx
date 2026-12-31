// Correct record (UEP-110): the panel, from opening it to what it sends.
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { correction, siteOf } from './fixtures'

vi.mock('../../../api/client', () => ({ default: { get: vi.fn(), post: vi.fn(), defaults: { baseURL: '/api/v1' } } }))
const api = (await import('../../../api/client')).default
const CorrectPanel = (await import('./CorrectPanel')).default
const { ToastProvider } = await import('../../../context/ToastContext')

const FILES = '/explorer/corrections/files'
const onSaved = vi.fn()
let upload

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:picked')
  upload = () => Promise.resolve({ data: { token: 'held', name: 'x', size: 1 } })
  api.get.mockResolvedValue({ data: correction() })
  api.post.mockImplementation((url, body) => (url === FILES ? upload(body) : Promise.resolve({ data: { sites: 1 } })))
})

async function draw(ids = [7]) {
  render(<ToastProvider><CorrectPanel ids={ids} onClose={() => {}} onSaved={onSaved} /></ToastProvider>)
  await act(async () => {})
}
const part = (name) => userEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}`) }))
const why = () => userEvent.type(screen.getByRole('textbox', { name: /Why is it modified/ }), 'Wrong file')
const save = () => userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
const sent = () => api.post.mock.calls.find(([url]) => url === '/explorer/corrections')?.[1]
const pdf = (name = 'new.pdf') => new File(['%PDF-1.4'], name, { type: 'application/pdf' })
const changes = () => within(screen.getByRole('list', { name: 'What changes' })).getAllByRole('listitem').map((l) => l.textContent)

describe('letter files', () => {
  beforeEach(async () => {
    await draw()
    await part('ICT')
    await userEvent.click(screen.getByRole('checkbox', { name: 'V1' }))
  })

  it('opens the files of the letter, and replaces one', async () => {
    expect(screen.getByRole('link', { name: 'letter-70.pdf' })).toHaveAttribute('href', '/api/v1/explorer/sites/7/letters/files/31')
    await userEvent.upload(screen.getByLabelText('Replace letter-70.pdf'), pdf())
    expect(changes()).toEqual(['ICT files, V1letter-70.pdf to new.pdf'])
    await why()
    await save()
    expect(sent()).toMatchObject({ reason: 'Wrong file', changes: [{ part: 'ict', village: 1, value: { no: 'ICT-70', files: { remove: [31], add: ['held'] } } }] })
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
  })

  it('removes a file, and takes it back', async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Remove letter-70.pdf' }))
    expect(changes()).toEqual(['ICT files, V1letter-70.pdf to Empty'])
    await userEvent.click(screen.getByRole('button', { name: 'Keep letter-70.pdf' }))
    expect(screen.queryByRole('list', { name: 'What changes' })).toBeNull()
  })

  it('says why a file is not accepted, and does not save over it', async () => {
    upload = () => Promise.reject({ response: { data: { detail: { message: 'This file is damaged.' } } } })
    await userEvent.upload(screen.getByLabelText('New files: Add files'), pdf())
    expect(await screen.findByText('This file is damaged.')).toBeInTheDocument()
    await why()
    await save()
    expect(screen.getByText('Remove the file that was not accepted.')).toBeInTheDocument()
    expect(sent()).toBeUndefined()
  })
})

describe('SSV reports', () => {
  it('adds one to a village without a report', async () => {
    await draw()
    expect(screen.getByRole('link', { name: 'ssv-1.zip' })).toHaveAttribute('href', '/api/v1/drive-tests/evidence/90/download')
    await userEvent.upload(screen.getByLabelText('Add the SSV report of V2'), new File(['PK'], 'two.zip'))
    const form = api.post.mock.calls[0][1]
    expect([form.get('kind'), form.get('village')]).toEqual(['report', '2'])
    await why()
    await save()
    expect(sent().changes).toEqual([{ part: 'report', site: 7, village: 2, key: undefined, value: { add: 'held', remove: false } }])
  })

  it('are not there for many sites together', async () => {
    api.get.mockResolvedValue({ data: correction([siteOf(), siteOf({ id: 8, code: 'W4319' })]) })
    await draw([7, 8])
    expect(screen.queryByText(/SSV reports/)).toBeNull()
  })
})

it('needs a change and a reason, and shows what the server says', async () => {
  await draw()
  expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull()
  await part('Site')
  await userEvent.click(screen.getByRole('button', { name: 'Use CPM' }))
  await save()
  expect(screen.getByText('Write why it is modified.')).toBeInTheDocument()
  await why()
  api.post.mockRejectedValue({ response: { data: { detail: { message: 'Pick the DT contractor.' } } } })
  await save()
  expect(await screen.findByText('Pick the DT contractor.')).toBeInTheDocument()
  expect(sent().changes).toEqual([{ part: 'site', site: 7, village: undefined, key: 'power', value: 'Permanent' }])
  expect(onSaved).not.toHaveBeenCalled()
})

it('reads first: a press opens the field, and Undo brings the old value back', async () => {
  await draw()
  await part('Site')
  expect(screen.queryByRole('textbox', { name: 'County' })).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Modify County' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'County' }), 'x')
  expect(changes()).toEqual(['CountyAhar to Aharx'])
  await userEvent.click(screen.getByRole('button', { name: 'Undo County' }))
  expect(screen.queryByRole('list', { name: 'What changes' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Modify County' })).toHaveTextContent('Ahar')
})

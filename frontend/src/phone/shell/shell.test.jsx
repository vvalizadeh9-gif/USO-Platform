// Exports and the way back on a phone (UEP-93).
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom'
import { useLayoutEffect, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FrameContext } from './frame'
import { markPlace, useGoBack, useLayers } from './history'
import ExportSheet from './ExportSheet'
import Sheet from './Sheet'

const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/client', () => ({ default: { get } }))

const FILE = { title: 'Status', note: 'One row for each village', name: 'status.xlsx', path: '/kpi/status.xlsx', params: { scope: 'all' } }

function Frame({ children }) {
  const [sheets, setSheets] = useState(null), location = useLocation()
  useLayoutEffect(() => { markPlace(location) }, [location])
  return <FrameContext.Provider value={{ speak: () => {}, sheets }}>{children}<div ref={setSheets} /></FrameContext.Provider>
}
function List() {
  const { sheet, openSheet } = useLayers(), back = useGoBack('/home')
  return (
    <>
      <h1>List</h1>
      <button type="button" onClick={back}>Back</button>
      <button type="button" onClick={() => openSheet({ name: 'export' })}>Open export</button>
      {sheet && <Sheet title="Export">file</Sheet>}
    </>
  )
}
const at = (path, element) => {
  window.history.replaceState(null, '', path)
  return render(<BrowserRouter><Frame>{element}</Frame></BrowserRouter>)
}

beforeEach(() => {
  get.mockReset().mockResolvedValue({ data: new Blob(['x']), headers: { 'content-disposition': 'attachment; filename="UEP_status.xlsx"' } })
  URL.createObjectURL = vi.fn(() => 'blob:x')
})
afterEach(() => {
  delete navigator.share
  delete navigator.canShare
})

describe('an export', () => {
  const phoneShares = (share) => Object.assign(navigator, { canShare: () => true, share })

  it('is shared by the phone, with the name UEP gave it', async () => {
    const share = vi.fn().mockResolvedValue()
    phoneShares(share)
    at('/x', <ExportSheet file={FILE} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Share' }))
    await waitFor(() => expect(share).toHaveBeenCalled())
    expect(share.mock.calls[0][0].files[0].name).toBe('UEP_status.xlsx')
    expect(get).toHaveBeenCalledWith('/kpi/status.xlsx', expect.objectContaining({ params: { scope: 'all' }, responseType: 'blob' }))
  })

  it('asks for one more press when the first one expired, without a second file', async () => {
    const share = vi.fn().mockRejectedValueOnce(new DOMException('late', 'NotAllowedError')).mockResolvedValue()
    phoneShares(share)
    at('/x', <ExportSheet file={FILE} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Share' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Share file' }))
    await waitFor(() => expect(share).toHaveBeenCalledTimes(2))
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('is only saved where the phone cannot share files', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    at('/x', <ExportSheet file={FILE} />)
    const save = await screen.findByRole('button', { name: 'Save' })
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull()
    fireEvent.click(save)
    await waitFor(() => expect(click).toHaveBeenCalled())
    click.mockRestore()
  })

  it('says why it needs a connection', async () => {
    get.mockRejectedValue(Object.assign(new Error('Network Error'), { isAxiosError: true }))
    at('/x', <ExportSheet file={FILE} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('needs a connection')
  })
})

describe('going back', () => {
  const pages = <Routes><Route path="/home" element={<h1>Home</h1>} /><Route path="/list" element={<List />} /></Routes>

  it('closes the sheet first and stays on the page', async () => {
    at('/list', pages)
    fireEvent.click(screen.getByRole('button', { name: 'Open export' }))
    expect(await screen.findByRole('dialog', { name: 'Export' })).toBeInTheDocument()
    act(() => window.history.back())
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('heading', { name: 'List' })).toBeInTheDocument()
  })

  it('goes to the parent when a link opened the page', () => {
    at('/list', pages)
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('heading', { name: 'Home' })).toBeInTheDocument()
  })
})

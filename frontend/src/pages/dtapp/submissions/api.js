// Drive test, Submissions: every call the page makes, in one place.
import api from '../../../api/client'
import { describeBlobError, filenameFrom, saveBlob } from '../../../lib/download'

const BASE = '/submissions'
const get = (path, params) => api.get(`${BASE}${path}`, { params }).then((r) => r.data)
const post = (path, body) => api.post(`${BASE}${path}`, body).then((r) => r.data)

function form(fields) {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== null && value !== '') data.append(key, value)
  }
  return data
}

export const fetchSummary = () => get('/summary')
export const fetchReady = (params) => get('/ready', params)
export const fetchBatches = () => get('/batches')
export const fetchBatch = (number) => get(`/batches/${number}`)
export const fetchFollowUp = () => get('/follow-up')
export const fetchVillages = () => get('/villages')
export const fetchOwnerCandidates = () => get('/owner/candidates')
export const fetchCpmOnly = () => get('/cpm-only')
/** The contractor's own sites and which of them went to ICT. */
export const fetchMine = () => get('/mine')
export const sendAfterAll = (villageIds) => post('/counted/clear', { village_ids: villageIds })
/** The package link: a plain URL the signed-in browser downloads with its cookie. */
export const packageUrl = (token, part = 1) => `${window.location.origin}/api/v1${BASE}/packages/${token}?part=${part}`

export const createDraft = (villageIds) => post('/batches', { village_ids: villageIds })
export const removeVillage = (number, villageId) => api.delete(`${BASE}/batches/${number}/villages/${villageId}`)
export const cancelDraft = (number) => post(`/batches/${number}/cancel`)
export const markSent = (number, { no, date, file }) =>
  post(`/batches/${number}/send`, form({ mtn_letter_no: no, mtn_letter_date: date, file }))
export const addLetter = (number, kind, { no, date, file }) =>
  post(`/batches/${number}/letters/${kind}`, form({ no, date, file }))
/** The file alone: the letter's number and date stay as they are. */
export const setLetterFile = (number, kind, file) => post(`/batches/${number}/letters/${kind}/file`, form({ file }))
export const markRaised = (itemIds, note) => post('/follow-up/raise', { item_ids: itemIds, note: note || null })
export const sendAgain = (itemIds) => post('/follow-up/resend', { item_ids: itemIds })
export const setOwner = (userId) => api.put(`${BASE}/owner`, { user_id: userId }).then((r) => r.data)
export const previewImport = (file) => post('/import/preview', form({ file }))
export const commitImport = (file, { digest, date, no, number }) =>
  post('/import/commit', form({ file, digest, mtn_letter_date: date, mtn_letter_no: no, number }))

/** What a selection is: its villages, and its number when it is a whole batch.
 * @typedef {{ village_ids: number[], batch?: number }} Selection */

/** @param {Selection} chosen */
export const fetchShare = (chosen) => post('/share', chosen)
export const makeLink = (chosen) => post('/share/link', chosen)
export const turnOffLink = (linkId) => api.delete(`${BASE}/share/link/${linkId}`)

/** Saves a file the server names; throws a readable message on failure. */
async function save(request, fallback) {
  try {
    const res = await request
    saveBlob(res.data, filenameFrom(res.headers, fallback))
  } catch (err) {
    throw new Error(await describeBlobError(err))
  }
}
const BLOB = { responseType: 'blob' }
export const saveShareExcel = (chosen, name) => save(api.post(`${BASE}/share/excel`, chosen, BLOB), name)
export const saveShareZip = (chosen, part, name) => save(api.post(`${BASE}/share/zip`, chosen, { ...BLOB, params: { part } }), name)
export const letterFileUrl = (fileId) => `${BASE}/files/${fileId}`

import api from '../../../api/client'

const ROOT = '/admin/backup-files/restore'

/** Sends a copy to the server in parts, each tried three times. Returns its
 * number there. `onPart` gets 0 to 1. */
export async function sendCopy(file, partBytes, onPart) {
  const { data } = await api.post(ROOT, { filename: file.name, size: file.size })
  for (let at = 0, number = 0; at < file.size; at += partBytes, number += 1) {
    await sendPart(`${ROOT}/${data.id}/parts/${number}`, file.slice(at, at + partBytes))
    onPart(Math.min(1, (at + partBytes) / file.size))
  }
  return data.id
}

async function sendPart(url, part, tries = 3) {
  try {
    await api.put(url, part, { headers: { 'Content-Type': 'application/octet-stream' } })
  } catch (err) {
    // A refusal stays one. Only a broken connection or a busy server is tried again.
    const status = err.response?.status
    if (tries <= 1 || (status && status < 500)) throw err
    await new Promise((done) => setTimeout(done, 1500))
    await sendPart(url, part, tries - 1)
  }
}

export const startPutBack = (id, password, confirm) => api.post(`${ROOT}/${id}/start`, { password, confirm })
export const stopPutBack = () => api.delete(ROOT)

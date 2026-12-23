import { useState } from 'react'
import DetailsDrawer from '../../../components/insights-kit/DetailsDrawer'
import { detailMessage } from '../../../lib/apiError'
import { Chip } from '../cells'
import { HistoryState } from '../SiteHistory'
import { useLoad } from '../useLoad'
import { useRadioKeys } from '../useRadioKeys'
import * as api from './api'

/** Who prepares and sends the batches: one of the coordinators. */
export default function OwnerPanel({ onClose, onSaved }) {
  const list = useLoad(() => api.fetchOwnerCandidates().then((d) => d.rows), 'owners')
  const [picked, setPicked] = useState(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const onKeyDown = useRadioKeys()
  const people = list.data ?? []
  const now = people.find((p) => p.is_owner)
  const chosen = people.find((p) => p.id === picked) ?? now

  const save = async () => {
    setBusy(true)
    setFailed('')
    try {
      await api.setOwner(chosen.id)
      onSaved(`${chosen.name} is the owner of Submissions`)
    } catch (err) {
      setFailed(detailMessage(err, 'The owner was not changed. Please try again.'))
      setBusy(false)
    }
  }
  return (
    <DetailsDrawer bySide path={[{ key: 'owner', name: 'Change owner' }]} onStep={onClose} onClose={onClose}
      summary="The owner prepares and sends the batches to ICT HQ. The PM can always act too."
      footer={<button type="button" className="ik-main-button" disabled={!chosen || chosen === now || busy} aria-busy={busy || undefined} onClick={save}>Make owner</button>}>
      <div className="dta-form">
        {!list.data && <HistoryState error={list.error} onRetry={list.reload} what="The list of coordinators" />}
        {list.data && !people.length && <p className="dta-quiet">There is no active coordinator. An Admin adds one in Admin, Users.</p>}
        <div className="dta-choices is-two" role="radiogroup" aria-label="Coordinators" onKeyDown={onKeyDown}>
          {people.map((p, i) => (
            <button key={p.id} type="button" role="radio" aria-checked={p === chosen} tabIndex={p === chosen || (!chosen && i === 0) ? 0 : -1} onClick={() => setPicked(p.id)}>
              <i className="dta-dot" />
              <span className="dta-two"><b><bdi>{p.name}</bdi></b><small>{p.regions?.length ? p.regions.join(', ') : 'No CRA region'}</small></span>
              {p.is_owner && <Chip>Owner now</Chip>}
            </button>
          ))}
        </div>
        {failed && <p className="wk-wrong" role="alert">{failed}</p>}
      </div>
    </DetailsDrawer>
  )
}

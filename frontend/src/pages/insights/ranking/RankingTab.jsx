// Ranking: a live league of contractors, coordinators and regional managers,
// each against their own kind, by ICT/CRA approvals (UEP-44; the Points mode
// was removed by UEP-51).
//
// One request brings every step of every group, so playback and the slicers
// never fetch again. The URL carries the tab in its path and the period,
// technology, Approved/Remaining choice and current step in its query, so back
// and forward work and a view can be shared.
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE, can } from '../../../lib/access'
import DrillPanel from '../../home/DrillPanel'
import ApprovalsSlicer from './ApprovalsSlicer'
import LeagueColumn from './LeagueColumn'
import LatestMoves from './LatestMoves'
import PeriodChip from './PeriodChip'
import PerfHeader from '../shared/PerfHeader'
import PlaybackControls from './PlaybackControls'
import { useRpData } from '../shared/hooks'
import { RpCard } from '../shared/parts'
import usePlayback from './usePlayback'
import {
  buildBoard, drillQuery, latestMoves, leaderAnnouncement, rangeText, readState, writeState,
} from './rankingModel'
import './ranking.css'

export default function RankingTab() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const state = readState(params)
  const query = state.from ? { from: state.from, to: state.to } : {}
  const { data, error, loading, retry } = useRpData('/kpi/ranking', query)

  const update = (patch, replace = false) =>
    setParams((prev) => writeState({ ...readState(prev), ...patch }), { replace })

  return (
    <>
      <PerfHeader tab="ranking" />
      <div className="rp-body rk-body">
        {data ? (
          <Board key={`${data.total}:${data.steps.map((s) => s.start).join()}`} data={data} state={state}
            update={update} canExport={can(user, FEATURE.EXPORTS)} />
        ) : (
          <RpCard label="Ranking" loading={loading} error={error} onRetry={retry} />
        )}
      </div>
    </>
  )
}

function Board({ data, state, update, canExport }) {
  const { steps } = data
  const playback = usePlayback(steps.length, state.step)
  const [views, setViews] = useState([])
  const ctx = useMemo(
    () => ({ tech: state.tech, show: state.show }),
    [state.tech, state.show],
  )

  // A frame changes with the step or a slicer; Move compares it with the
  // frame before.
  const key = JSON.stringify([playback.step, ctx])
  const [frame, setFrame] = useState(() => ({
    key, step: playback.step, board: buildBoard(data, playback.step, ctx), announcement: '',
  }))
  if (frame.key !== key) {
    const next = buildBoard(data, playback.step, ctx, frame.board)
    setFrame({
      key, step: playback.step, board: next,
      // Only a step that finished announces anything: who now leads a group.
      announcement: frame.step !== playback.step ? leaderAnnouncement(next, frame.board) : '',
    })
  }
  const { board, announcement } = frame

  useEffect(() => { update({ step: playback.step }, true) }, [playback.step]) // eslint-disable-line react-hooks/exhaustive-deps

  const events = latestMoves(board, ctx)
  const open = (group, row) => setViews([{
    kind: 'status', title: row.name, crumb: group.label, unit: 'villages',
    endpoint: '/kpi/ranking/drill', xlsx: '/kpi/ranking/drill.xlsx',
    params: drillQuery({ group: group.key, person: row.id, step: playback.step, ctx, from: state.from, to: state.to }),
  }])

  return (
    <>
      <div className="rk-controls">
        <PlaybackControls steps={steps} step={playback.step} playing={playback.playing}
          onToggle={playback.toggle} onJump={playback.jump} />
        <PeriodChip text={rangeText(steps[0].start, steps[steps.length - 1].end)} from={state.from} to={state.to}
          onApply={(from, to) => update({ from, to, step: null })} />
      </div>
      <ApprovalsSlicer tech={state.tech} show={state.show}
        onTech={(tech) => update({ tech })} onShow={(show) => update({ show })} />
      <div className="rk-grid">
        {board.map((group) => (
          <LeagueColumn key={group.key} group={group} ctx={ctx} playing={playback.playing} step={playback.step} steps={steps} onOpen={open} />
        ))}
      </div>
      <LatestMoves events={events} />
      <div className="rk-sr" role="status" aria-live="polite">{announcement}</div>
      <DrillPanel views={views} canExport={canExport}
        onPush={(v) => setViews((vs) => [...vs, v])} onBack={() => setViews((vs) => vs.slice(0, -1))}
        onClose={() => setViews([])} />
    </>
  )
}

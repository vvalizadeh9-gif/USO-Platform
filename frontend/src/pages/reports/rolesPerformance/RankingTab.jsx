// Ranking: a live league of contractors, coordinators and regional managers,
// each against their own kind, by points or by ICT/CRA approvals (UEP-44).
//
// One request brings every step of every group for both modes, so playback,
// mode switches and a points edit never fetch again. The URL carries the tab
// in its path and the mode, period, technology, Approved/Remaining choice and
// current step in its query, so back and forward work and a view can be shared.
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../../../api/client'
import { useAuth } from '../../../context/AuthContext'
import { useToast } from '../../../context/ToastContext'
import { FEATURE, can } from '../../../lib/access'
import DrillPanel from '../../home/DrillPanel'
import ApprovalsSlicer from './ApprovalsSlicer'
import LeagueColumn from './LeagueColumn'
import MovesTicker from './MovesTicker'
import PeriodChip from './PeriodChip'
import PerfHeader from './PerfHeader'
import PlaybackControls from './PlaybackControls'
import PointsPanel from './PointsPanel'
import { useRpData } from './hooks'
import { RpCard } from './parts'
import usePlayback from './usePlayback'
import {
  MODES, buildBoard, drillQuery, leaderAnnouncement, rangeText, readState, tickerEvents, tileWidth, writeState,
} from './rankingModel'
import './ranking.css'

export default function RankingTab({ search }) {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const state = readState(params)
  const query = state.from ? { from: state.from, to: state.to } : {}
  const { data, error, loading, retry } = useRpData('/kpi/ranking', query)

  const update = (patch, replace = false) =>
    setParams((prev) => writeState({ ...readState(prev), ...patch }), { replace })

  return (
    <>
      <PerfHeader tab="ranking" search={search} />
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

/** The rules as the panel and the points sum use them. */
const asRules = (rules) => rules.map(({ item_key, points, enabled }) => ({ item_key, points, enabled }))

function useRules(data) {
  const toast = useToast()
  const [rules, setRules] = useState(() => asRules(data.rules))
  const save = async (next) => {
    const before = rules
    setRules((rs) => rs.map((r) => (r.item_key === next.item_key ? next : r)))
    try {
      await api.put('/kpi/ranking/rules', { rules: [next] })
    } catch (err) {
      setRules(before)
      const detail = err?.response?.data?.detail
      toast.error('Points not saved', typeof detail === 'string' ? detail : 'Could not save the points.')
    }
  }
  return [rules, save]
}

function Board({ data, state, update, canExport }) {
  const { steps } = data
  const playback = usePlayback(steps.length, state.step)
  const [rules, saveRule] = useRules(data)
  const [views, setViews] = useState([])
  const ctx = useMemo(
    () => ({ mode: state.mode, tech: state.tech, show: state.show, rules }),
    [state.mode, state.tech, state.show, rules],
  )

  // A frame changes with the step, the mode or slicer, or the points; Move and
  // the flips compare it with the frame before.
  const key = JSON.stringify([playback.step, ctx])
  const [frame, setFrame] = useState(() => ({
    key, step: playback.step, board: buildBoard(data, playback.step, ctx), previous: null, announcement: '',
  }))
  if (frame.key !== key) {
    const next = buildBoard(data, playback.step, ctx, frame.board)
    setFrame({
      key, step: playback.step, board: next, previous: frame.board,
      // Only a step that finished announces anything: who now leads a group.
      announcement: frame.step !== playback.step ? leaderAnnouncement(next, frame.board) : '',
    })
  }
  const { board, previous, announcement } = frame

  useEffect(() => { update({ step: playback.step }, true) }, [playback.step]) // eslint-disable-line react-hooks/exhaustive-deps

  const width = tileWidth(board.flatMap((g) => g.rows.map((r) => r.value)))
  const events = tickerEvents(board, ctx)
  const open = (group, row) => setViews([{
    kind: 'status', title: row.name, crumb: group.label, unit: 'villages',
    endpoint: '/kpi/ranking/drill', xlsx: '/kpi/ranking/drill.xlsx',
    params: drillQuery({ group: group.key, person: row.id, step: playback.step, ctx, from: state.from, to: state.to }),
  }])

  return (
    <>
      <div className="rk-controls">
        <div className="rk-seg" role="group" aria-label="Ranking mode">
          {MODES.map((m) => (
            <button key={m.key} type="button" aria-pressed={state.mode === m.key} onClick={() => update({ mode: m.key })}>
              {m.label}
            </button>
          ))}
        </div>
        <PlaybackControls steps={steps} step={playback.step} playing={playback.playing}
          onToggle={playback.toggle} onJump={playback.jump} />
        <PeriodChip text={rangeText(steps[0].start, steps[steps.length - 1].end)} from={state.from} to={state.to}
          onApply={(from, to) => update({ from, to, step: null })} />
      </div>
      {state.mode === 'points'
        ? <PointsPanel rules={rules} canEdit={data.can_edit_rules} onChange={saveRule} />
        : <ApprovalsSlicer tech={state.tech} show={state.show}
          onTech={(tech) => update({ tech })} onShow={(show) => update({ show })} />}
      <div className="rk-grid">
        {board.map((group) => (
          <LeagueColumn key={group.key} group={group} previous={previous?.find((g) => g.key === group.key)}
            width={width} ctx={ctx} playing={playback.playing} step={playback.step} steps={steps} onOpen={open} />
        ))}
      </div>
      <MovesTicker events={events} playing={playback.playing} />
      <div className="rk-sr" role="status" aria-live="polite">{announcement}</div>
      <DrillPanel views={views} canExport={canExport}
        onPush={(v) => setViews((vs) => [...vs, v])} onBack={() => setViews((vs) => vs.slice(0, -1))}
        onClose={() => setViews([])} />
    </>
  )
}

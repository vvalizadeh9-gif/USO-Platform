import { Fragment, useCallback, useEffect, useState } from 'react'
import { Plus } from '../../components/carbon'
import api from '../../api/client'
import Select from '../../components/Select'
import { ConfirmDialog, EmptyState, Loading, SegmentedControl } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { FEATURE, can } from '../../lib/access'
import { formatNumber } from '../../lib/numbers'
import { forgetReasons } from '../../lib/reasons'
import { roleLabel } from '../../lib/roles'
import '../../styles/sla-policies.css'

/**
 * Admin › Reasons (UEP-40): the three lists people pick from, kept here
 * instead of in the code. Built on the Problem categories pattern: one
 * table, inline edit, an active switch, no delete.
 *
 * * Rejection categories: each is a basket, so each has an owner; moving a
 *   category with open villages asks first, then moves them.
 * * DT send-back reasons and validation return reasons; a return reason may
 *   need a note (Other).
 *
 * Switching one off hides it from the pickers; history keeps its name. A
 * rename keeps the row, so history follows the new name. Admin edits; PM reads.
 */
const LISTS = [
  { key: 'categories', label: 'Rejection categories', noun: 'category',
    hint: 'Picked when ICT or CRA rejects a technology. Each category is a basket: its owner fixes the villages rejected under it.' },
  { key: 'dt-send-back', label: 'DT send-back', noun: 'reason',
    hint: 'Picked on Drive test › Tests when a drive test is sent back to its contractor.' },
  { key: 'validation-return', label: 'Validation return', noun: 'reason',
    hint: 'Picked in ICT and CRA validation when a filing goes back to the contractor.' },
]

const ownerLabel = (owner) => (owner === 'Contractor' ? "Contractor (the village's site contractor)" : roleLabel(owner))

function errorText(err) {
  const detail = err?.response?.data?.detail
  return typeof detail === 'string' ? detail : 'Please try again.'
}

export default function ReasonsTab() {
  const { user } = useAuth()
  const toast = useToast()
  const canEdit = can(user, FEATURE.REASONS, 'edit')
  const [list, setList] = useState('categories')
  const [data, setData] = useState(null) // { rows, owners }
  const [editing, setEditing] = useState(null) // row id | 'new' | null
  const [busy, setBusy] = useState(false)
  const [moving, setMoving] = useState(null) // { row, body } waiting for confirmation
  const current = LISTS.find((l) => l.key === list)
  const isCategories = list === 'categories'
  const base = isCategories ? '/admin/rejection-categories' : `/admin/reasons/${list}`

  const load = useCallback(() => {
    setData(null)
    api.get(base)
      .then((r) => setData(isCategories ? { rows: r.data.categories, owners: r.data.owners } : { rows: r.data, owners: [] }))
      .catch(() => setData({ rows: [], owners: [] }))
  }, [base, isCategories])
  useEffect(() => { load() }, [load])
  useEffect(() => setEditing(null), [list])

  async function send(id, body, success) {
    setBusy(true)
    try {
      if (id === 'new') await api.post(base, body)
      else await api.patch(`${base}/${id}`, body)
      forgetReasons()
      if (success) toast.success(success)
      setEditing(null)
      load()
    } catch (err) {
      toast.error('Could not save', errorText(err))
    } finally {
      setBusy(false)
    }
  }

  function save(row, body) {
    // A new owner for a category with open villages moves them: ask first.
    if (row && isCategories && body.basket_role && body.basket_role !== row.basket_role && row.open_cases > 0) {
      setMoving({ row, body })
      return
    }
    send(row ? row.id : 'new', body, row ? `${body.label || row.label} saved` : `${body.label} added`)
  }

  async function move(index, delta) {
    const rows = data.rows
    const a = rows[index]
    const b = rows[index + delta]
    if (!a || !b) return
    setBusy(true)
    try {
      await api.patch(`${base}/${a.id}`, { sort: b.sort })
      await api.patch(`${base}/${b.id}`, { sort: a.sort })
      forgetReasons()
      load()
    } catch (err) {
      toast.error('Could not reorder', errorText(err))
    } finally {
      setBusy(false)
    }
  }

  const cols = isCategories ? 5 : list === 'validation-return' ? 5 : 4
  return (
    <div className="card rsn" style={{ overflow: 'hidden' }}>
      <div className="card-pad rsn-head">
        <SegmentedControl
          label="Reason list"
          options={LISTS.map((l) => ({ key: l.key, label: l.label }))}
          value={list}
          onChange={setList}
        />
        <p className="dim rsn-hint">{current.hint}</p>
        {canEdit ? (
          <button className="btn btn-primary btn-sm" onClick={() => setEditing('new')} disabled={editing === 'new'}>
            <Plus size={14} /> Add {current.noun}
          </button>
        ) : (
          <span className="pill pill-dim">View only</span>
        )}
      </div>

      {editing === 'new' && (
        <div className="card-pad" style={{ paddingTop: 0 }}>
          <ReasonForm list={list} owners={data?.owners || []} busy={busy}
            onCancel={() => setEditing(null)} onSave={(body) => save(null, body)} />
        </div>
      )}

      {!data ? (
        <Loading label={`Loading ${current.label.toLowerCase()}`} />
      ) : data.rows.length === 0 ? (
        <div style={{ padding: 20 }}><EmptyState title={`No ${current.noun === 'category' ? 'categories' : 'reasons'} yet`} /></div>
      ) : (
        <div className="rsn-scroll">
          <table aria-label={current.label}>
            <thead>
              <tr>
                <th style={{ width: 92 }}>Order</th>
                <th>{isCategories ? 'Category' : 'Reason'}</th>
                {isCategories && <th>Owner (basket)</th>}
                {isCategories && <th>Open villages</th>}
                {list === 'validation-return' && <th>Note</th>}
                <th style={{ width: 90 }}><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r, i) => (
                <Fragment key={r.id}>
                  <tr style={{ opacity: r.active ? 1 : 0.55 }}>
                    <td>
                      <span className="rsn-order">
                        <button type="button" className="btn btn-sm btn-ghost" aria-label={`Move ${r.label} up`}
                          disabled={!canEdit || busy || i === 0} onClick={() => move(i, -1)}>↑</button>
                        <button type="button" className="btn btn-sm btn-ghost" aria-label={`Move ${r.label} down`}
                          disabled={!canEdit || busy || i === data.rows.length - 1} onClick={() => move(i, 1)}>↓</button>
                      </span>
                    </td>
                    <td style={{ fontWeight: 500 }}>
                      {r.label}
                      {!r.active && <span className="pill pill-dim" style={{ marginLeft: 8 }}>Switched off</span>}
                    </td>
                    {isCategories && <td>{ownerLabel(r.basket_role)}</td>}
                    {isCategories && <td className="tnum">{formatNumber(r.open_cases)}</td>}
                    {list === 'validation-return' && <td>{r.needs_note ? 'Required' : 'Optional'}</td>}
                    <td>
                      {canEdit && (
                        <button className="btn btn-sm btn-ghost" onClick={() => setEditing(editing === r.id ? null : r.id)}>
                          {editing === r.id ? 'Close' : 'Edit'}
                        </button>
                      )}
                    </td>
                  </tr>
                  {editing === r.id && (
                    <tr>
                      <td colSpan={cols + 1} className="rsn-edit">
                        <ReasonForm list={list} row={r} owners={data.owners} busy={busy}
                          onCancel={() => setEditing(null)} onSave={(body) => save(r, body)} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(moving)}
        title="Move open villages?"
        message={moving ? `${formatNumber(moving.row.open_cases)} open villages will move to ${ownerLabel(moving.body.basket_role)}'s basket.` : ''}
        confirmLabel="Move them"
        busy={busy}
        onCancel={() => setMoving(null)}
        onConfirm={async () => {
          const { row, body } = moving
          await send(row.id, { ...body, confirm_move: true }, `${body.label || row.label} saved; villages moved`)
          setMoving(null)
        }}
      />
    </div>
  )
}

function ReasonForm({ list, row, owners, busy, onSave, onCancel }) {
  const isCategories = list === 'categories'
  const [label, setLabel] = useState(row?.label || '')
  const [owner, setOwner] = useState(row?.basket_role || '')
  const [active, setActive] = useState(row?.active ?? true)
  const [needsNote, setNeedsNote] = useState(row?.needs_note ?? false)
  const valid = label.trim().length >= 2 && (!isCategories || owner)

  const submit = (e) => {
    e.preventDefault()
    if (!valid) return
    onSave({
      label: label.trim(),
      ...(isCategories ? { basket_role: owner } : {}),
      ...(list === 'validation-return' ? { needs_note: needsNote } : {}),
      ...(row ? { active } : {}),
    })
  }

  return (
    <form className="rsn-form" onSubmit={submit}>
      <div className="row wrap" style={{ gap: 10, alignItems: 'flex-end' }}>
        <div className="field" style={{ flex: 2, minWidth: 200, margin: 0 }}>
          <label htmlFor={`rsn-label-${row?.id ?? 'new'}`}>{isCategories ? 'Category name' : 'Reason'}</label>
          <input id={`rsn-label-${row?.id ?? 'new'}`} className="input" value={label} maxLength={isCategories ? 60 : 80}
            autoFocus={!row} onChange={(e) => setLabel(e.target.value)} />
        </div>
        {isCategories && (
          <div className="field" style={{ flex: 2, minWidth: 220, margin: 0 }}>
            <label id={`rsn-owner-${row?.id ?? 'new'}`}>Owner</label>
            <Select className="input" aria-labelledby={`rsn-owner-${row?.id ?? 'new'}`} value={owner}
              placeholder="Choose an owner…" onChange={(e) => setOwner(e.target.value)}
              options={owners.map((o) => ({ value: o, label: ownerLabel(o) }))} />
          </div>
        )}
      </div>
      {list === 'validation-return' && (
        <label className="row" style={{ gap: 8, fontSize: 13, cursor: 'pointer' }}>
          <input type="checkbox" checked={needsNote} onChange={(e) => setNeedsNote(e.target.checked)} />
          <span>Note required</span>
        </label>
      )}
      {row && (
        <label className="row" style={{ gap: 8, fontSize: 13, cursor: 'pointer' }}>
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          <span>
            Active
            <span className="dim" style={{ marginLeft: 6, fontSize: 12 }}>
              — switched off, it leaves the pickers; history keeps its name.
            </span>
          </span>
        </label>
      )}
      <div className="row" style={{ gap: 8 }}>
        <button type="submit" className="btn btn-primary btn-sm" disabled={!valid || busy}>
          {row ? 'Save changes' : isCategories ? 'Add category' : 'Add reason'}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

// ICT / CRA validation's village inbox (UEP-32 §4.3): every filed village,
// grouped by letter (late first). Tick villages or whole letters; confirm or
// return one row at a time or the selection. Clicking a row focuses it and
// shows its letter on the right.
import { useEffect, useRef } from 'react'
import Icon from '../../components/Icon'
import { formatNumber } from '../../lib/numbers'
import { toPersianDigits } from '../../lib/persianDigits'
import { dueTag, letterState, techState } from './villageModel'

function LetterCheckbox({ state, label, onChange }) {
  const ref = useRef(null)
  useEffect(() => { if (ref.current) ref.current.indeterminate = state === 'some' }, [state])
  return <input ref={ref} type="checkbox" aria-label={label} checked={state === 'all'} onChange={onChange} />
}

const RESULT = {
  approved: { mark: '✓', word: 'approved' },
  rejected: { mark: '✕', word: 'rejected' },
  not_filed: { mark: '', word: 'not filed' },
}

/** One chip per technology; the ✓ or ✕ says it without the colour. */
function FiledResult({ techs }) {
  return (
    <span className="vx-results">
      {techs.map((t) => {
        const state = techState(t)
        const { mark, word } = RESULT[state]
        return (
          <span key={t.tech} className={`vx-result is-${state}`} title={`${t.tech} ${word}`}>
            {t.tech}{mark && <span aria-hidden="true"> {mark}</span>}<span className="sr-only"> {word}</span>
          </span>
        )
      })}
    </span>
  )
}

function GroupRow({ letter, rows, selected, onToggleLetter, onOpen, colSpan }) {
  const due = dueTag(letter.due_days)
  return (
    <tr className="vx-group">
      <td className="vx-check">
        <LetterCheckbox state={letterState(rows, selected)} label={`Select letter ${letter.number}`} onChange={() => onToggleLetter(rows)} />
      </td>
      <td colSpan={colSpan}>
        <div className="vx-group-line">
          <button type="button" className="vx-letter-btn" onClick={() => onOpen(letter.id)}>
            Letter <bdi dir="rtl" className="fa">{toPersianDigits(letter.number)}</bdi>
          </button>
          <span className="vx-group-meta">
            {letter.contractor && <><bdi dir="rtl" className="fa">{letter.contractor}</bdi> · </>}
            {letter.date_shamsi && <><bdi dir="rtl" className="fa">{toPersianDigits(letter.date_shamsi)}</bdi> · </>}
            {formatNumber(rows.length)} {rows.length === 1 ? 'village' : 'villages'}
          </span>
          <span className={`vx-due${due.late ? ' is-late' : ''}`}>{due.text}</span>
        </div>
      </td>
    </tr>
  )
}

function VillageRow({ row, selected, focused, leaving, categories, category, onCategory, onToggle, onFocus, onConfirm, onReturn }) {
  const name = row.village_name || row.village_code
  return (
    <tr className={`vx-row${focused ? ' is-focused' : ''}${selected ? ' is-selected' : ''}${leaving ? ' is-leaving' : ''}`} onClick={(e) => { if (!e.target.closest('button, input, select')) onFocus(row) }}>
      <td className="vx-check">
        <input type="checkbox" aria-label={`Select ${row.village_code}`} checked={selected} onChange={() => onToggle(row.submission_id)} />
      </td>
      <td>
        <button type="button" className="vx-village-btn" aria-current={focused ? 'true' : undefined} onClick={() => onFocus(row)}>
          <span className="vx-name fa" dir="auto">{name}</span>
          <span className="vx-place">
            <bdi dir="ltr">{row.village_code}</bdi> · site <bdi dir="ltr">{row.site_code}</bdi>
            {row.province && <> · <bdi className="fa" dir="auto">{row.province}</bdi></>}
          </span>
        </button>
      </td>
      <td><FiledResult techs={row.techs} /></td>
      <td>
        {row.has_rejection ? (
          <span className="vx-cat-pill">
            <select className="vx-cat" aria-label={`Category for ${row.village_code}`}
              value={category ?? row.proposed_category ?? ''} onChange={(e) => onCategory(row.submission_id, e.target.value)}>
              {!row.proposed_category && <option value="">Category</option>}
              {categories.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
            </select>
            <Icon name="chevron--down" size={16} />
          </span>
        ) : <span className="fr-sub">—</span>}
      </td>
      <td className="vx-actions">
        <button type="button" className="vx-act is-confirm" aria-label={`Confirm ${row.village_code}`} onClick={() => onConfirm([row])}>
          <Icon name="checkmark" size={16} />Confirm
        </button>
        <button type="button" className="vx-act is-return" aria-label={`Return ${row.village_code}`} onClick={() => onReturn([row])}>
          <Icon name="undo" size={16} />Return
        </button>
      </td>
    </tr>
  )
}

export default function VillageInbox({
  groups, selected, focusedId, categories, chosenCategory, leaving,
  onToggle, onToggleLetter, onFocus, onOpenLetter, onCategory, onConfirm, onReturn, empty,
}) {
  if (!groups.length) return <div className="vx-scroll">{empty}</div>
  return (
    <div className="vx-scroll">
      <table className="fr-table vx-table">
        <colgroup>
          <col className="vx-col-check" /><col /><col className="vx-col-tech" /><col className="vx-col-cat" /><col className="vx-col-act" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col"><span className="sr-only">Select</span></th>
            <th scope="col">Village</th>
            <th scope="col">Filed result</th>
            <th scope="col">Category</th>
            <th scope="col" className="vx-actions">Decision</th>
          </tr>
        </thead>
        {groups.map(({ letter, rows }) => (
          <tbody key={letter.id}>
            <GroupRow letter={letter} rows={rows} selected={selected} onToggleLetter={onToggleLetter} onOpen={onOpenLetter} colSpan={4} />
            {rows.map((row) => (
              <VillageRow
                key={row.submission_id}
                row={row}
                selected={selected.has(row.submission_id)}
                focused={row.submission_id === focusedId}
                categories={categories}
                category={chosenCategory[row.submission_id]}
                onCategory={onCategory}
                onToggle={onToggle}
                onFocus={onFocus}
                onConfirm={onConfirm}
                onReturn={onReturn}
                leaving={leaving.has(row.submission_id)}
              />
            ))}
          </tbody>
        ))}
      </table>
    </div>
  )
}

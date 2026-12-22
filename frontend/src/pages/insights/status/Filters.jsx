import { useState } from 'react'
import Glyph from '../../../components/insights-kit/Glyph'
import SelectField from '../../../components/insights-kit/SelectField'
import { useFetch } from '../../drivetest/dashboard/hooks'
import { GROUP_LABELS, chooseLabel } from './model'

const COUNTRY = 'country'
const KINDS = [{ value: COUNTRY, label: 'Whole country' }, ...Object.entries(GROUP_LABELS).map(([value, label]) => ({ value, label }))]
const NO_PARAMS = {}

/** Whose work the page shows. The server decides what each role may choose:
 * a contractor reads its own name, a coordinator or regional manager may
 * narrow their area to one contractor in it, PM and Viewer pick anyone. */
export default function Filters({ own, ownName, scope, setScope }) {
  const { data: lenses } = useFetch('/kpi/lenses', NO_PARAMS, !own)
  if (own) return ownName ? <output className="ik-own" aria-label="Contractor">{ownName}</output> : null
  if (!lenses) return null
  return lenses.selectable
    ? <AnyMember lenses={lenses} scope={scope} setScope={setScope} />
    : <OwnArea contractors={lenses.contractors ?? []} scope={scope} setScope={setScope} />
}

/** Today's members, then people who own nothing any more. A member that came
 * with the link and is in neither list is still named. */
function membersOf(lenses, lens, scope) {
  const keys = [...(lenses.options?.[lens] ?? []), ...(lenses.past?.[lens] ?? [])]
  if (scope && !keys.includes(scope.key)) keys.push(scope.key)
  const labels = lenses.labels?.[lens] ?? {}
  return keys.map((key) => ({ value: key, label: labels[key] ?? key }))
}

/** Two lists: the kind, then the member. Until a member is chosen the page
 * stays on the whole country. */
function AnyMember({ lenses, scope, setScope }) {
  const [pending, setPending] = useState(null)
  const lens = scope?.lens ?? pending ?? COUNTRY
  const chooseKind = (kind) => {
    setPending(kind === COUNTRY ? null : kind)
    if (scope) setScope(null)
  }
  const chosen = lens !== COUNTRY
  return (
    <>
      <SelectField label="Look at" options={KINDS} value={lens} onChange={chooseKind} changed={chosen} />
      {chosen && (
        <>
          <SelectField key={lens} grow label={GROUP_LABELS[lens] ?? 'Which'} options={membersOf(lenses, lens, scope)}
            value={scope?.key} placeholder={GROUP_LABELS[lens] ? chooseLabel(lens) : 'Choose'} startOpen={!scope} changed={scope != null}
            onChange={(key) => setScope({ lens, key })} />
          <ClearButton label="Back to the whole country" onClear={() => chooseKind(COUNTRY)} />
        </>
      )}
    </>
  )
}

const MY_AREA = ''

function OwnArea({ contractors, scope, setScope }) {
  const options = [{ value: MY_AREA, label: 'My area' }, ...contractors.map((name) => ({ value: name, label: name }))]
  if (options.length === 1) return <output className="ik-own" aria-label="Area">My area</output>
  return (
    <>
      <SelectField label="Contractor working there" options={options} value={scope?.key ?? MY_AREA} changed={scope != null}
        onChange={(key) => setScope(key === MY_AREA ? null : { lens: 'contractor', key })} />
      {scope && <ClearButton label="Back to my area" onClear={() => setScope(null)} />}
    </>
  )
}

function ClearButton({ label, onClear }) {
  return (
    <button type="button" className="ik-clear" aria-label={label} title={label} onClick={onClear}>
      <Glyph name="close" size={18} />
    </button>
  )
}

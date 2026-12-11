// The Status filter button (Design C): one summary ("Villages · Whole
// country") and a popover of pill groups. PM and Viewer pick a kind (province,
// CRA region, contractor, coordinator, RM) and then one of them; a
// coordinator or RM may narrow to a contractor working in their provinces; a
// contractor has nothing to pick. The server decides what each may see.
import { useState } from 'react'
import { useInsights } from '../../../components/insights/useInsights'
import { scopeSummary } from './model'

export const KINDS = [
  { value: 'country', label: 'Whole country' },
  { value: 'province', label: 'Province' },
  { value: 'region', label: 'CRA region' },
  { value: 'contractor', label: 'Contractor' },
  { value: 'coordinator', label: 'Coordinator' },
  { value: 'rm', label: 'Regional manager' },
]

export function useScopeFilter({ scope, onScope, comparer, own, enabled = true }) {
  const { data } = useInsights(enabled && !own ? '/kpi/lenses' : null)
  const [kind, setKind] = useState(scope?.lens ?? 'country')
  const labels = data?.labels?.province ?? {}
  const provinceLabel = (key) => labels[key] ?? key
  const summary = scopeSummary({ scope, comparer, own, ownLabel: data?.key, provinceLabel })
  if (own || !data) return { summary, groups: [], reset: null }

  if (!data.selectable) {
    const options = [{ value: '', label: 'My area' }, ...(data.contractors ?? []).map((c) => ({ value: c, label: c }))]
    return {
      summary,
      groups: options.length > 1
        ? [{ id: 'contractor', label: 'Contractor working there', options, value: scope?.key ?? '',
          onChange: (v) => onScope(v ? { lens: 'contractor', key: v } : null) }]
        : [],
      reset: scope ? () => onScope(null) : null,
    }
  }

  const shownKind = scope?.lens ?? kind
  const members = shownKind === 'country' ? [] : [...(data.options?.[shownKind] ?? []), ...(data.past?.[shownKind] ?? [])]
  const groups = [{
    id: 'kind', label: 'Look at', options: KINDS, value: shownKind,
    onChange: (v) => {
      setKind(v)
      if (v === 'country' || scope) onScope(null)
    },
  }]
  if (members.length) {
    groups.push({
      id: 'member',
      label: KINDS.find((k) => k.value === shownKind)?.label ?? 'Which',
      options: members.map((key) => ({ value: key, label: shownKind === 'province' ? provinceLabel(key) : key })),
      value: scope?.lens === shownKind ? scope.key : null,
      onChange: (v) => onScope({ lens: shownKind, key: v }),
    })
  }
  return {
    summary,
    groups,
    provinceLabel,
    reset: () => {
      setKind('country')
      onScope(null)
    },
  }
}

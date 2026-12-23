import { useMemo } from 'react'
import api from '../../api/client'
import { useLoad } from './useLoad'

const loadSummary = () => api.get('/drive-test/pipeline/summary').then((r) => r.data)

/** The days each step allows, from Admin, SLA policies. Without them the
 * lists still work, only nothing is late. */
export function useSla() {
  const { data } = useLoad(loadSummary, 'summary')
  return useMemo(() => ({
    hcAssign: data?.hc1?.sla_days ?? null,
    hcCheck: data?.hc2?.sla_days ?? null,
    dtAssign: data?.dt4?.sla_days ?? null,
    dtTest: data?.dt5?.sla_days ?? null,
    dtReview: data?.dt6?.sla_days ?? null,
  }), [data])
}

import api from '../../../api/client'
import { useLoad } from '../useLoad'

const NONE = []
const load = () => api.get('/reference/problem-categories').then((r) => r.data.filter((c) => c.active !== false).map((c) => c.name))

/** The teams a problem can go to, by the name of what they fix. */
export const useTeams = () => useLoad(load, 'teams', { memo: 'fix-teams' }).data ?? NONE

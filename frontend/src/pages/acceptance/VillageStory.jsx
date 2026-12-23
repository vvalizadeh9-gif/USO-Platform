import { useCallback } from 'react'
import { fetchStory } from './api'
import Story from './Story'
import { useLoad } from '../../components/useLoad'

/** Everything that happened to a village with one authority. */
export default function VillageStory({ villageId, authority }) {
  const read = useCallback(() => fetchStory(villageId, authority), [villageId, authority])
  const { data, error, reload } = useLoad(read)
  if (data) return <Story steps={data.steps} />
  if (!error) return <div className="av-story-bones" role="status" aria-label="Loading the history"><i /><i /><i /></div>
  return (
    <div className="av-problem" role="alert">
      <span>{error}</span>
      <button type="button" className="wk-link" onClick={reload}>Try again</button>
    </div>
  )
}

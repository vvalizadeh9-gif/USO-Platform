import GlidingTabs from '../../../components/work-kit/GlidingTabs'
import { useSubmissions } from './submissionsContext'

/** The views of Submissions, at the top of the first card (UEP-91): the title
 * row keeps only the title, the filters and the search. */
export default function ViewTabs({ children }) {
  const { views } = useSubmissions()
  return <div className="dta-views"><GlidingTabs look="card" label="Show" {...views} />{children}</div>
}

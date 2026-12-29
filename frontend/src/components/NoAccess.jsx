import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { homeFor } from '../lib/roles'
import FramedMessage from './insights-kit/FramedMessage'

/**
 * The standard UEP "no access" screen: what a person sees when they open a
 * page their role may not use (a route guard, or a record the server answers
 * 403 for). Never a blank page and never a silent redirect.
 */
export default function NoAccess() {
  const { user } = useAuth()
  return (
    <FramedMessage title="No access" icon="shield" heading="You don't have access to this page">
      <Link className="ik-main-button" to={homeFor(user)}>Go to Home</Link>
    </FramedMessage>
  )
}

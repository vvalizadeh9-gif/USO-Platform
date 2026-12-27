import { useEffect, useState } from 'react'
import api from '../api/client'
import Icon from '../components/Icon'
import { useToast } from '../context/ToastContext'
import { detailMessage } from '../lib/apiError'

const PATH = '/kpi/rollout/subscription'

/** Whether the person gets the Monday email; null until it is known. */
function useSubscription() {
  const toast = useToast()
  const [isOn, setIsOn] = useState(null)
  useEffect(() => {
    let live = true
    api.get(PATH).then(({ data }) => live && setIsOn(data.subscribed)).catch(() => { /* no switch without its state */ })
    return () => { live = false }
  }, [])
  const toggle = async () => {
    try {
      const { data } = await api.put(PATH, { subscribed: !isOn })
      setIsOn(data.subscribed)
      toast.success(data.subscribed ? 'You get the numbers every Monday, 08:00' : 'No more Monday emails')
    } catch (err) {
      toast.error('Could not change this', detailMessage(err, 'Please try again.'))
    }
  }
  return [isOn, toggle]
}

/** The weekly email with the numbers of Rollout today: a switch at the foot of
 * the side bar. */
export default function MondayMail() {
  const [isOn, toggle] = useSubscription()
  if (isOn === null) return null
  return (
    <button type="button" className="ik-mail" role="switch" aria-checked={isOn} onClick={toggle}>
      <i className="ik-nav-tile" aria-hidden="true"><Icon name="email" size={16} /></i>
      <span className="ik-nav-words"><b>Monday email</b><span>{isOn ? 'On, 08:00' : 'Off'}</span></span>
      <s aria-hidden="true" />
    </button>
  )
}

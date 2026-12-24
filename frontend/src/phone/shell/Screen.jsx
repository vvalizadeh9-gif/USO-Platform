import { useEffect } from 'react'
import { useNavigationType } from 'react-router-dom'
import { refreshPage } from './refresh'
import { useFrame } from './frame'
import { useConnection } from './useConnection'
import Symbol from '../kit/Symbol'
import TabBar from './TabBar'

const clock = (at) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
const WORDS = { offline: 'No connection.', silent: 'UEP does not answer.' }

/** Over figures that could not be read again: how old they are. */
function OldFigures() {
  const { trouble, at } = useConnection()
  if (!trouble || !at) return null
  return (
    <p className="pn-offline" role="status">
      <Symbol name={trouble === 'offline' ? 'offline' : 'warning'} size={20} />
      <span><b>{WORDS[trouble]}</b> Figures of {clock(at)}</span>
      <button type="button" onClick={refreshPage}>Try again</button>
    </p>
  )
}

/**
 * One screen of the phone: its head, the page, and the bar at the bottom.
 * @param {{ title: string, head: React.ReactNode, foot?: React.ReactNode, isDeep?: boolean, children: React.ReactNode }} props
 *   title: what a screen reader hears when it opens.
 *   isDeep: a list, a site or the details of a number: no bar, a way back.
 */
export default function Screen({ title, head, foot, isDeep = false, children }) {
  const { speak } = useFrame(), isPushed = useNavigationType() === 'PUSH'
  useEffect(() => { speak(title) }, [speak, title])
  return (
    <main className={`pn-view ${isDeep && isPushed ? 'is-in' : 'is-fresh'}`} aria-label={title}>
      {head}
      <OldFigures />
      {children}
      {foot && <footer className="pn-act">{foot}</footer>}
      {!isDeep && <TabBar />}
    </main>
  )
}

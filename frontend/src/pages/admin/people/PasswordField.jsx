import { motion } from 'framer-motion'
import { useId, useRef, useState } from 'react'
import Glyph from '../../../components/insights-kit/Glyph'
import { copyText } from '../../../lib/copyText'
import { plural } from '../kit/words'
import { MIN_PASSWORD, newPassword, strengthOf } from './newPassword'

/** Type a password, or let UEP make one. */
export default function PasswordField({ value, onChange, label = 'Password', empty = `At least ${MIN_PASSWORD} characters` }) {
  const id = useId()
  const box = useRef(null)
  const [seen, setSeen] = useState(true)
  const [copied, setCopied] = useState(false)
  const [turns, setTurns] = useState(0)
  const strength = strengthOf(value)
  const change = (next) => { setCopied(false); onChange(next) }
  const make = () => { setTurns(turns + 1); setSeen(true); change(newPassword()) }
  const said = () => {
    if (!value) return empty
    if (!strength) return `${plural(MIN_PASSWORD - value.length, 'more character')}`
    return strength >= 4 ? 'Strong' : 'Good enough. Mix letters and numbers to make it stronger.'
  }
  return (
    <div className="adm-password" ref={box}>
      <header>
        <label htmlFor={id}>{label}</label>
        <button type="button" className="adm-make" onClick={make}><motion.i animate={{ rotate: turns * 180 }}><Glyph name="renew" size={18} /></motion.i>Generate</button>
      </header>
      <div>
        <input id={id} type={seen ? 'text' : 'password'} autoComplete="new-password" spellCheck={false} placeholder="Type your own" value={value} onChange={(e) => change(e.target.value)} />
        <button type="button" aria-label={seen ? 'Hide the password' : 'Show the password'} aria-pressed={seen} onClick={() => setSeen(!seen)}><Glyph name={seen ? 'eye' : 'lock'} size={20} /></button>
        <button type="button" aria-label="Copy the password" disabled={!value} onClick={() => copyText(value, box.current).then(() => setCopied(true), () => {})}><Glyph name={copied ? 'tick' : 'copy'} size={20} /></button>
      </div>
      <p className={strength ? 'is-good' : ''}>
        <span className="adm-meter" aria-hidden="true">{[1, 2, 3, 4].map((step) => <i key={step} className={value && strength >= (step === 1 ? 0 : step) ? 'is-on' : ''} />)}</span>{said()}
      </p>
    </div>
  )
}

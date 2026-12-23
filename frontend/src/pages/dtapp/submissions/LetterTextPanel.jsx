import { useRef, useState } from 'react'
import DetailsDrawer from '../../../components/insights-kit/DetailsDrawer'
import Glyph from '../../../components/insights-kit/Glyph'
import { copyText } from '../../../lib/copyText'

/** The words of the MTN letter of one batch, to paste. */
export default function LetterTextPanel({ number, text, onClose }) {
  const [said, setSaid] = useState('')
  const hostRef = useRef(null)
  const copy = () => copyText(text, hostRef.current).then(() => setSaid('Copied'), () => setSaid('Not copied. Please try again.'))
  return (
    <DetailsDrawer bySide path={[{ key: 'text', name: 'Letter text' }]} onStep={onClose} onClose={onClose} summary={`For the MTN letter of batch #${number}`}
      footer={<><span role="status" className="dta-said">{said}</span><button type="button" className="ik-main-button" onClick={copy}><Glyph name="copy" size={18} />Copy</button></>}>
      <div ref={hostRef} className="dta-form"><p className="dta-letter-text" dir="rtl" lang="fa">{text}</p></div>
    </DetailsDrawer>
  )
}

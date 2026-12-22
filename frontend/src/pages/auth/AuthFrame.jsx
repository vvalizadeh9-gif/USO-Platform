// The frame the sign-in and change-password pages share (UEP-26, UEP-72): an
// MTN yellow band across the top with slow waves and a button that pauses
// them, the UEP mark top-left, the big title, one centred card resting on the
// band's edge, and the footer. Always light, whatever the app's theme.
//
// The card's <h1> is the page heading; the big title is decorative text.
import { useState } from 'react'
import BandWaves from '../../components/band/BandWaves'
import PauseMotion from '../../components/band/PauseMotion'
import UepMark from '../../components/UepMark'

// eslint-disable-next-line no-undef
const VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : ''

const TITLE_WORDS = ['USO', 'Enterprise', 'Platform']

function Title() {
  return (
    <div className="uep-signin-hero">
      {/* Decorative, not the page heading (the card's <h1> is). The words are
          drawn one by one; assistive technology reads the whole name once. */}
      <p className="uep-signin-title">
        <span className="sr-only">{TITLE_WORDS.join(' ')}</span>
        {TITLE_WORDS.map((word, i) => (
          <span key={word} className="uep-signin-word" style={{ '--uep-word': i }} aria-hidden="true">
            {word}
          </span>
        ))}
      </p>
      <span className="uep-signin-rule" aria-hidden="true" />
    </div>
  )
}

export function AuthFooter() {
  return (
    <footer className="uep-signin-footer">
      <span>© {new Date().getFullYear()} USO</span>
      <span>Authorised use only. Sign-ins are recorded.</span>
      {VERSION ? <span>UEP {VERSION}</span> : <span />}
    </footer>
  )
}

/** The yellow circle that opens over the page after a successful sign-in. */
export function SignedInCurtain() {
  return (
    <div className="uep-signin-curtain" role="status">
      <UepMark size={72} onDark className="uep-signin-curtain-mark" />
      <p>Opening Home</p>
    </div>
  )
}

/**
 * @param {{ children: import('react').ReactNode, overlay?: import('react').ReactNode }} props
 *   overlay: drawn over the whole page (the signed-in curtain).
 */
export default function AuthFrame({ children, overlay = null }) {
  const [paused, setPaused] = useState(false)
  return (
    <div className="uep-signin">
      <div className="uep-signin-band" aria-hidden="true">
        <div className="uep-signin-band-top">
          <BandWaves paused={paused} />
        </div>
      </div>
      <header className="uep-signin-top">
        <span className="uep-signin-brand">
          <UepMark size={40} onDark animated className="uep-signin-mark" />
          <span className="uep-signin-wordmark">UEP</span>
        </span>
        <PauseMotion paused={paused} onToggle={() => setPaused((p) => !p)} />
      </header>
      <main className="uep-signin-main">
        <Title />
        <div className="uep-signin-card">{children}</div>
      </main>
      <AuthFooter />
      {overlay}
    </div>
  )
}

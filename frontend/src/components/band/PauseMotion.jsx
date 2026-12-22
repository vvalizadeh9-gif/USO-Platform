// Pause or play the background motion of a yellow band (UEP-72). Hidden under
// reduced motion, when there is nothing to pause (styles/band.css).
import Icon from '../Icon'

/** @param {{ paused: boolean, onToggle: () => void }} props */
export default function PauseMotion({ paused, onToggle }) {
  return (
    <button
      type="button"
      className="uep-band-pause"
      onClick={onToggle}
      aria-label={paused ? 'Play background motion' : 'Pause background motion'}
    >
      <Icon name={paused ? 'play--filled' : 'pause--filled'} size={20} />
    </button>
  )
}

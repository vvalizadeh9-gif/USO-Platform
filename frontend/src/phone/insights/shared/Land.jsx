import iranMap from '../../../pages/insights/map/iranMap.json'

const [, , WIDTH, HEIGHT] = iranMap.viewBox.split(' ').map(Number)

/**
 * Iran, one shape per place. A drawing only: the list beside it says and does
 * the same, for small places, the keyboard and a screen reader.
 * @param {{ shapes?: Record<string, { path: string }>, chosen?: string, fillOf: (id: string) => string | false, onPress: (id: string) => void }} props
 */
export default function Land({ shapes = iranMap.provinces, chosen, fillOf, onPress }) {
  return (
    <svg className="pn-land" viewBox={`-6 -6 ${WIDTH + 12} ${HEIGHT + 12}`} aria-hidden="true" data-testid="phone-map">
      {Object.entries(shapes).map(([id, { path }]) => <path key={id} d={path} fillRule="evenodd" data-shape={id} style={{ fill: fillOf(id) || 'var(--uep-ik-off)' }} onClick={() => onPress(id)} />)}
      {shapes[chosen] && <path className="is-on" d={shapes[chosen].path} fill="none" />}
    </svg>
  )
}

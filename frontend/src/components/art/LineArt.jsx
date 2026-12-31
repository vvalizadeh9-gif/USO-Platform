import { useId } from 'react'

const WHOLE = { x: -4, y: -4, width: 40, height: 40, maskUnits: 'userSpaceOnUse' }

/** Everything but what its children draw in black. */
const Mask = ({ id, children }) => <mask id={id} {...WHOLE}><path d="M-4-4h40v40H-4z" fill="white" />{children}</mask>

/** Solid shapes and lines of one colour, `grow` wider than drawn. */
const Solid = ({ fill, line, width, colour, grow = 0 }) => (
  <>
    {fill && <path d={fill} fill={colour} stroke={colour} strokeWidth={grow + 0.6} />}
    {line && <path d={line} fill="none" stroke={colour} strokeWidth={width + grow} />}
  </>
)

const ref = (id) => `url(#${id})`

/**
 * One of PAGE_ICONS inside a 32-grid svg. Gaps are cut out, not painted, so it
 * looks right on any ground. Lines are a little bolder at small sizes.
 */
export default function LineArt({ icon, size }) {
  const id = useId().replaceAll(':', '')
  const small = size <= 20
  const width = small ? 2.9 : size < 32 ? 2.5 : 2.1
  const { main, back, area, detail, fine, solid, line, cut, cutLine, under } = icon
  const badge = Boolean(cut || cutLine)
  const accent = Boolean(solid || line)
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <defs>
        {accent && !under && <Mask id={`${id}a`}><Solid fill={solid} line={line} width={width} colour="black" grow={badge ? 4 : 3} /></Mask>}
        {back && <Mask id={`${id}b`}><Solid fill={area} colour="black" grow={1} /></Mask>}
        {under && <Mask id={`${id}c`}><Solid fill={main} colour="black" grow={2.5} /></Mask>}
        {badge && <Mask id={`${id}c`}>{cut ? <path d={cut} /> : <Solid line={cutLine} width={width} colour="black" />}</Mask>}
      </defs>
      <g mask={accent && !under ? ref(`${id}a`) : undefined} fill="none" stroke="currentColor" strokeWidth={width}>
        {back && <path d={back} mask={ref(`${id}b`)} />}
        <path d={main} />
        {detail && <path d={detail} />}
        {fine && !small && <path d={fine} />}
      </g>
      {accent && <g mask={badge || under ? ref(`${id}c`) : undefined}><Solid fill={solid} line={line} width={width} colour="currentColor" /></g>}
    </g>
  )
}

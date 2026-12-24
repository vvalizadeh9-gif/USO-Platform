import { inT2 } from '../../../pages/budget/model'
import Sheet from '../../shell/Sheet'

/** The lines of one account, trillion rial.
 * @param {{ title: string, lines: { name: string, note?: string, value: number, className?: string }[] }} props */
export default function AccountSheet({ title, lines }) {
  return (
    <Sheet title={title} note="Trillion rial">
      <ol className="pn-sums">
        {lines.map(({ name, note, value, className }) => <li key={name} className={className}><span>{name}{note && <small>{note}</small>}</span><b>{inT2(value)}</b></li>)}
      </ol>
    </Sheet>
  )
}

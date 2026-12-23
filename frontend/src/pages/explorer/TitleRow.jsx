import { createPortal } from 'react-dom'
import { useOutletContext } from 'react-router-dom'

/** The title row of a page, drawn in the frame's top bar so the content starts
 * right under it. On a phone the frame gives no place, and it stays here. */
export default function TitleRow({ className = '', children }) {
  const place = useOutletContext()
  const row = <div className={`ik-head ${className}`.trim()} data-testid="page-header">{children}</div>
  return place ? createPortal(row, place) : row
}

import { Outlet } from 'react-router-dom'
import AdminMessages from './kit/AdminMessages'
import { landStyle } from './kit/provinces'

/** Around every Admin page (UEP-84): its messages and its motion. */
export default function AdminArea() {
  return <AdminMessages><div className="adm-area" style={landStyle}><Outlet /></div></AdminMessages>
}

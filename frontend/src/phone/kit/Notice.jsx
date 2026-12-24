import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useGoBack } from '../shell/history'
import Screen from '../shell/Screen'
import { tabsFor } from '../start'
import { BarHead } from './Heads'
import { Tile } from './Symbol'

/** A page that cannot be shown here: why, and the way to the person's start page.
 * @param {{ title: string, status: string, children: React.ReactNode }} props status: its icon */
export default function Notice({ title, status, children }) {
  const { user } = useAuth()
  const [first] = tabsFor(user), back = useGoBack(first?.to ?? '/')
  return (
    <Screen title={title} head={<BarHead title="UEP" onBack={first ? back : undefined} />}>
      <div className="pn-fit">
        <section className="pn-card pn-grow pn-trouble">
          <Tile status={status} tone="soft" />
          <h2>{title}</h2>
          <p>{children}</p>
          {first && <Link className="pn-main" to={first.to}>Go to {first.name}</Link>}
        </section>
      </div>
    </Screen>
  )
}

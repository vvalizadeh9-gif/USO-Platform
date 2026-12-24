import Screen from './shell/Screen'
import { Trouble } from './shell/States'
import { BandHead } from './kit/Heads'

/** The page itself could not be fetched: there is no connection. */
export default function PageMissing({ onLoadAgain }) {
  return <Screen title="No connection" head={<BandHead title="UEP" />}><Trouble error={null} onRetry={onLoadAgain} /></Screen>
}

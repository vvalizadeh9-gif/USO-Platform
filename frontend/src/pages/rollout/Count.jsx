import useCountUp from '../home/useCountUp'
import { formatNumber } from '../../lib/numbers'

/** A figure that counts up once on first show (UEP-55 §4). */
export default function Count({ value }) {
  return <>{formatNumber(useCountUp(value))}</>
}

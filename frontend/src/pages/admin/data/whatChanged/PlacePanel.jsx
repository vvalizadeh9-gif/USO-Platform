import { useNavigate } from 'react-router-dom'
import ProvinceCell from '../../../../components/ProvinceCell'
import { useReads } from '../../../../lib/useReads'
import { PageWait } from '../../kit/AdminPage'
import { Go, Sheet } from '../../kit/parts'
import { ChangeLines, States } from './ChangeLines'
import { cpmName } from './files'
import { typeName } from './model'

/** One CPM file in the history of a place. */
const InFile = ({ file, changes, open }) => (
  <li className={open ? 'is-open' : ''}>
    <h3>{cpmName(file)}</h3>
    <ChangeLines changes={changes} notes />
    <States changes={changes} />
  </li>
)

/** One site or village: what this file changed, and every CPM file before it. */
export default function PlacePanel({ place, fileId, onClose }) {
  const navigate = useNavigate()
  const { data, error, reload } = useReads([{ url: '/admin/cpm/changes', params: { site_code: place.site_code, site_type: place.site_type, village_code: place.village_code ?? undefined } }])
  const isVillage = place.entity === 'village'
  const name = isVillage ? place.village_name : place.site_code
  const inUep = place.state !== 'outside'
  return (
    <Sheet label={`Changes of ${name}`} onClose={onClose}
      foot={inUep && <Go onClick={() => navigate(`/explorer?q=${encodeURIComponent(place.site_code)}`)}>Open in Explorer</Go>}>
      <div className="wc-one">
      <h2 className="adm-huge">{name}</h2>
      <p className="adm-hint">{isVillage && <>{place.village_code}, site {place.site_code}, </>}{typeName(place.kind === 'type' ? place.new : place.type)}, <ProvinceCell name={place.province} /></p>
      {!data && <PageWait error={error} onRetry={reload} />}
      {data && <ol className="wc-story">{data[0].map((entry) => <InFile key={entry.file.id} {...entry} open={entry.file.id === fileId} />)}</ol>}
      </div>
    </Sheet>
  )
}

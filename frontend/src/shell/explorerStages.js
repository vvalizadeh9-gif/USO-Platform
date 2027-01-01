import { STAGE_KEYS, stageName } from '../pages/explorer/explorerModel'

const LINES = [{ id: 'all', label: 'All sites' }, ...STAGE_KEYS.map((key) => ({ id: key, label: stageName(key), section: 'By stage' }))]

/** Explorer is one list, so its side bar holds the list by stage (UEP-125).
 * A press keeps the other filters and the search. The open line follows the
 * filter; a site page has none. */
export function explorerSideBar(app, pathname, search) {
  const onList = pathname === '/explorer'
  const pages = LINES.map((line) => {
    const params = new URLSearchParams(onList ? search : '')
    params.delete('view')
    if (line.id === 'all') params.delete('stage')
    else params.set('stage', line.id)
    return { ...line, route: `/explorer${params.size ? `?${params}` : ''}` }
  })
  const open = new URLSearchParams(search).get('stage') ?? 'all'
  return { app: { ...app, pages }, page: onList ? pages.find(({ id }) => id === open) : undefined }
}

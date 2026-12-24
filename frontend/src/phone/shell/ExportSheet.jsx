import { canShareFiles } from '../../lib/download'
import Symbol, { Tile } from '../kit/Symbol'
import Sheet from './Sheet'
import { useExport } from './useExport'

/** @typedef {{ title: string, note?: string, name: string, path?: string, params?: object }} ExportFile */

/** What the file holds, and the two ways to take it.
 * @param {{ file: ExportFile & { make?: () => Promise<object> }, children?: React.ReactNode }} props children: a choice between files */
export default function ExportSheet({ file, children }) {
  const { busy, error, ready, isOffline, share, save } = useExport(file)
  return (
    <Sheet title="Export">
      {children}
      <div className="pn-paper">
        <Tile line="file" />
        <span><b dir="auto">{file.title}</b>{file.note && <small>{file.note}</small>}</span>
      </div>
      {error && <p className="pn-notice is-bad" role="alert">{isOffline ? 'The file is made by UEP, so it needs a connection. Your page and its filters stay as they are.' : error}</p>}
      {ready && <p className="pn-lead" role="status">The file is ready.</p>}
      <div className={canShareFiles() ? 'pn-two' : 'pn-stack'} aria-busy={busy}>
        {canShareFiles() && (
          <button type="button" className="pn-main" onClick={busy ? undefined : share}>
            <Symbol name="share" size={22} />{ready ? 'Share file' : 'Share'}
          </button>
        )}
        <button type="button" className={canShareFiles() ? 'pn-second' : 'pn-main'} onClick={busy ? undefined : save}>
          <Symbol name="download" size={22} />Save
        </button>
      </div>
      <p className="pn-hint" role="status">{busy ? 'Preparing the file' : ''}</p>
    </Sheet>
  )
}

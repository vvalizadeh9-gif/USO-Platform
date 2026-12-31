import DetailsDrawer from '../../components/insights-kit/DetailsDrawer'
import Glyph from '../../components/insights-kit/Glyph'
import { useFileExport } from '../../components/insights-kit/useFileExport'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { FEATURE, can } from '../../lib/access'
import { describeBlobError } from '../../lib/download'
import { letterFiles } from './api'
import { plural, stageName, stageOf } from './explorerModel'
import { letterFacts, letterTitle } from './letterModel'
import LetterView, { LetterCovers, LetterTabs } from './LetterView'
import SendDriveTest from './SendDriveTest'
import SiteHistory from './SiteHistory'
import SsvLetters from './SsvLetters'
import VillageTag from './VillageTag'

function LetterWalk({ letters, at, onOpen }) {
  const step = (way, icon, label) => (
    <button type="button" className="ik-icon-button" disabled={!letters[at + way]} aria-label={label} title={label}
      onClick={() => onOpen(letters[at + way].id)}><Glyph name={icon} /></button>
  )
  return (
    <div className="xp-walk" role="group" aria-label="Letters of the site">
      {step(-1, 'left', 'Earlier letter')}<span>{at + 1} of {letters.length}</span>{step(1, 'right', 'Later letter')}
    </div>
  )
}

function DownloadButton({ siteId, file }) {
  const toast = useToast()
  const save = () => letterFiles(siteId).downloadEvidence(file)
    .catch(async (err) => toast.error('Download failed', await describeBlobError(err)))
  return <button type="button" className="ik-second-button" onClick={save}><Glyph name="download" />Download</button>
}

function ExportVillages({ siteId }) {
  const { busy, save } = useFileExport()
  return (
    <button type="button" className="ik-second-button" aria-busy={busy}
      onClick={busy ? undefined : () => save('/explorer/sites/export', { ids: [siteId] }, 'explorer_site.xlsx')}>
      <Glyph name="download" />{busy ? 'Preparing' : 'Export villages'}
    </button>
  )
}

/** A letter: what it says, the villages it covers, and its files. */
function letterProps({ record, panel, onChange }) {
  const { letters } = record
  const at = letters.findIndex((l) => l.id === panel.letter)
  const letter = letters[at]
  const file = letter.files[panel.file ?? 0]
  return {
    className: 'xp-panel is-letter',
    path: [{ key: 'letter', name: letterTitle(letter) }],
    summary: letterFacts(letter),
    onBack: panel.from ? () => onChange(panel.from) : undefined,
    tools: letters.length > 1 && <LetterWalk letters={letters} at={at} onOpen={(id) => onChange({ ...panel, letter: id, file: 0 })} />,
    top: <LetterCovers letter={letter} villages={record.villages} />,
    footer: file && (
      <>
        <LetterTabs files={letter.files} at={panel.file ?? 0} onPick={(i) => onChange({ ...panel, file: i })} />
        <DownloadButton siteId={record.id} file={file} />
      </>
    ),
    children: <LetterView key={file?.id ?? letter.id} siteId={record.id} letter={letter} file={file} />,
  }
}

/** The history. A letter opened from it comes back to the same place. */
function historyProps({ record, panel, onChange, history }) {
  const isOpen = stageOf(record.status) !== 'done'
  return {
    className: 'xp-panel is-history',
    path: [{ key: 'history', name: `History of ${panel.village ?? record.site_code}` }],
    children: (
      <SiteHistory history={history} village={panel.village} letters={record.letters} back={panel.back}
        now={isOpen && !panel.village ? stageName(stageOf(record.status)) : null} isLate={record.status.late_days > 0}
        onLetter={(letter, top) => onChange({ kind: 'letter', letter, from: { ...panel, back: { letter, top } } })} />
    ),
  }
}

function villagesProps({ record, canExport }) {
  return {
    className: 'xp-panel',
    path: [{ key: 'villages', name: plural(record.villages.length, 'target village') }],
    summary: record.site_code,
    footer: canExport && <ExportVillages siteId={record.id} />,
    children: <div className="xp-chips is-all">{record.villages.map((v) => <VillageTag key={v.id} village={v} />)}</div>,
  }
}

function ssvProps({ record }) {
  return {
    className: 'xp-panel',
    path: [{ key: 'ssv', name: 'SSV letters' }],
    summary: record.site_code,
    children: <SsvLetters sends={record.journey.sent_to_ict} />,
  }
}

const PANELS = { ssv: ssvProps, letter: letterProps, history: historyProps, villages: villagesProps }

/**
 * The one side panel of a site page. `panel` says what is in it: a letter, the
 * history (of the site, or of one village), all villages, or the
 * PM's drive test upload. Going from the history to a letter changes what is in it; the sheet
 * itself does not move again.
 */
export default function SitePanel({ record, history, panel, onChange, onDone }) {
  const { user } = useAuth()
  if (!panel) return null
  if (panel.kind === 'send') return <SendDriveTest record={record} onClose={() => onChange(null)} onDone={onDone} />
  const props = PANELS[panel.kind]({ record, panel, onChange, history, canExport: can(user, FEATURE.EXPORTS) })
  return <DetailsDrawer onClose={() => onChange(null)} {...props} />
}

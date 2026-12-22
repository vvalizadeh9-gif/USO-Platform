import { useMemo } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import { EmailView, ImageView, PdfView } from '../validation/EvidenceViewer'
import { SheetGrid } from '../validation/LetterViewer'
import { letterFiles } from './api'
import { plural } from './explorerModel'
import { fileTabs, letterTitle } from './letterModel'
import VillageTag from './VillageTag'
import '../../styles/validation.css'

/** The villages the letter answers. Those of other sites are only counted. */
export function LetterCovers({ letter, villages }) {
  const byId = new Map(villages.map((v) => [v.id, v]))
  return (
    <div className="xp-covers">
      <div className="xp-chips" role="group" aria-label="Villages of this letter">
        {letter.villages.map(({ id }) => byId.has(id) && <VillageTag key={id} village={byId.get(id)} />)}
        {letter.other_villages > 0 && <span className="xp-none">and {plural(letter.other_villages, 'village')} of other sites</span>}
      </div>
    </div>
  )
}

/** One tab per file, where the letter has more than one. */
export function LetterTabs({ files, at, onPick }) {
  if (files.length < 2) return null
  return (
    <div className="ik-words is-small xp-files" role="group" aria-label="Files of this letter">
      {fileTabs(files).map((name, i) => (
        <button key={files[i].id} type="button" aria-pressed={i === at} title={files[i].name} onClick={() => onPick(i)}>{name}</button>
      ))}
    </div>
  )
}

function NoScan() {
  return (
    <div className="xp-empty">
      <Glyph name="letter" size={28} />
      <b>No scan of this letter in UEP</b>
      <span>Its number and date came with the CPM file.</span>
    </div>
  )
}

/** The file itself, in the views of the acceptance pages. */
export default function LetterView({ siteId, letter, file }) {
  const source = useMemo(() => letterFiles(siteId), [siteId])
  if (!file) return <NoScan />
  const title = `${letterTitle(letter)}, ${file.name}`
  if (file.kind === 'pdf') return <PdfView src={source.fileUrl(file.id)} page={1} zoom="fit" title={title} />
  if (file.kind === 'image') return <ImageView src={source.fileUrl(file.id)} zoom={100} alt={title} />
  if (file.kind === 'email') return <EmailView file={file} source={source} />
  if (/xlsx$/i.test(file.extension)) return <SheetGrid file={file} load={source.fetchSheet} />
  return <div className="xp-empty"><b>This file cannot be shown here</b><span>Download it to read it.</span></div>
}

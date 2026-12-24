import { BUDGET_FILES } from '../../../pages/admin/data/budgetFiles'
import { dayText } from '../../../pages/admin/kit/words'
import { SEEN, count, inT } from '../../../pages/budget/model'
import { Press } from '../../kit/Figures'
import { Tile } from '../../kit/Symbol'
import Sheet from '../../shell/Sheet'
import { Loaded } from '../../shell/States'
import { useRead } from '../../shell/useRead'

const whenOf = ({ at, by }) => [dayText(at), by].filter(Boolean).join(', ')

/** The files behind the budget, to look at. */
export function SourcesPage({ toCheck, onOpen }) {
  const read = useRead('/budget/sources')
  return (
    <Loaded read={read}>
      {(sources) => (
        <div className="pn-fit">
          <section className="pn-card pn-grow">
            <h2>Files in use</h2>
            <ul className="pn-plain">
              {sources.map((source) => {
                const { current, name, files } = source, look = BUDGET_FILES.find(({ key }) => key === source.source)
                return (
                  <li key={source.source}>
                    <Press onPress={files.length ? () => onOpen(source) : undefined}>
                      <Tile line={current ? 'approved' : look?.icon ?? 'file'} tone={current ? 'accepted' : 'soft'} />
                      <span><small>{name}</small><b>{current?.summary ?? 'No file yet'}</b><small>{current ? `${whenOf(current)}, ${count(files.length)} ${files.length === 1 ? 'file' : 'files'}` : look?.note}</small></span>
                    </Press>
                  </li>
                )
              })}
            </ul>
          </section>
          {toCheck.length > 0 && <section className="pn-notice"><b>To check</b><ul>{toCheck.map(({ what, count: n, amount }) => <li key={what}>{what}: {count(n)}{amount >= SEEN && `, ${inT(amount)} T`}</li>)}</ul></section>}
          <p className="pn-hint">New files are added on the computer. The rest comes from UEP itself.</p>
        </div>
      )}
    </Loaded>
  )
}

/** Every file of one source, the one in use marked. */
export function FilesSheet({ source: { name, files, current } }) {
  return (
    <Sheet title={name}>
      <ol className="pn-sums">
        {files.map((file) => (
          <li key={file.id}><span>{file.summary}<small>{[file.filename, whenOf(file)].join(', ')}</small></span>{file.id === current?.id ? <b>In use</b> : file.taken_out && <small>Taken out</small>}</li>
        ))}
      </ol>
    </Sheet>
  )
}

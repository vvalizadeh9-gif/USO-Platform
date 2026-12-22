import { ssvProblem } from '../../components/SsvUpload'

/**
 * Files to their villages: all to `village` when it is given, otherwise each
 * to the village whose ID is in its name. The longest ID wins, so 12 does not
 * take the file of 1234.
 *
 * @param {{ id: number, code: string }[]} villages
 * @param {File[]} files
 * @param {{ id: number }} [village]
 * @returns {{ reports: Record<number, { file?: File, error?: string }>, lost: string[] }}
 */
export function matchFiles(villages, files, village) {
  const byCode = villages.filter((v) => v.code).sort((a, b) => String(b.code).length - String(a.code).length)
  const reports = {}
  const lost = []
  for (const file of files) {
    const target = village ?? byCode.find((v) => file.name.includes(String(v.code)))
    const problem = ssvProblem(file)
    if (target) reports[target.id] = problem ? { error: problem } : { file }
    else lost.push(file.name)
  }
  return { reports, lost }
}

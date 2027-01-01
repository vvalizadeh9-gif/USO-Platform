/**
 * The pages of Insights for somebody who starts on Rollout today (UEP-101,
 * UEP-102): under the question they answer, each with a few words on what it
 * shows. Everybody else has the flat list of appRegistry.js.
 * @type {{ name: string, lines: Record<string, string> }[]}
 */
export const QUESTIONS = [
  { name: 'How far are we?', lines: { dashboards: 'Tested and waiting', 'acceptance-dashboard': 'ICT and CRA results', map: 'Every province', budget: 'Given and used', po: 'Orders to issue' } },
  { name: 'What is stuck?', lines: { status: 'Why villages wait', gaps: 'Missing approvals' } },
  { name: 'Who delivers?', lines: { contractors: 'Progress, late work', ranking: 'Highest and lowest', activity: 'Work done each day' } },
]

/** The pages in the order of the questions, with their `section` and `line`. */
const underQuestions = (pages) => QUESTIONS.flatMap(({ name, lines }) => Object.entries(lines).flatMap(([id, line]) => (
  pages.filter((page) => page.id === id).map((page) => ({ ...page, section: name, line }))
)))

/** The same apps, with the pages of Insights under their questions. */
export const withQuestions = (apps) => apps.map((app) => (app.id === 'insights' ? { ...app, pages: underQuestions(app.pages) } : app))

/** An app whose pages say what they show: each has a `line`. */
export const isTold = (app) => Boolean(app?.pages.some((page) => page.line))

/** Runs of pages with the same caption: `[{ name, pages }]`. */
export function groupsOf(pages) {
  const groups = []
  for (const page of pages) {
    const last = groups.at(-1)
    if (last?.name === page.section) last.pages.push(page)
    else groups.push({ name: page.section, pages: [page] })
  }
  return groups
}

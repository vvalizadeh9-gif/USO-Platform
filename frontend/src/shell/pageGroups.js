/** An app whose pages say what they show (Insights): each has a `line`. */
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

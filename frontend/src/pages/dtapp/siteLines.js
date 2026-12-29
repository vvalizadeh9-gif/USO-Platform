// A pasted list of sites, "Site ID-Site type" (UEP-114). The server reads each
// line; this only cuts the text into lines.

const HEADER = /^site\s*id/i

/** One entry of each line. Two Excel columns come with a tab between them. */
export const linesOf = (text) => text.split(/[\n,;،]+/)
  .map((line) => line.split('\t').map((part) => part.trim()).filter(Boolean).join('-'))
  .filter((line) => line && !HEADER.test(line))

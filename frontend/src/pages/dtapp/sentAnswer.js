/** What the reviewer said of a drive test that was sent. */
export const ANSWERS = {
  waiting: { name: 'Waiting', tone: 'wait' },
  approved: { name: 'Approved', tone: 'good' },
  sent_back: { name: 'Sent back', tone: 'bad' },
}

/** @returns {keyof typeof ANSWERS} waiting until the server has an answer */
export const answerOf = (row) => (ANSWERS[row.answer] ? row.answer : 'waiting')

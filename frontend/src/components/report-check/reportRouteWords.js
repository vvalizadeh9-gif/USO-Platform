/** Every text of <uep-report-route>, in one place so that it can be translated:
 * `data.words` takes the same keys. */
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`

export const WORDS = {
  items: { level: 'Signal level', quality: 'Signal quality', down: 'Download', least3: 'Over 512 kbps', least4: 'Over 2 Mbps', up: 'Upload' },
  /** The same items in a sentence. */
  long: { level: 'signal level', quality: 'signal quality', down: 'average download', least3: 'share of samples over 512 kbps', least4: 'share of samples over 2 Mbps', up: 'average upload' },
  atLeast: (limit) => `min ${limit}`,
  villages: 'Villages', result: 'Resolution 283 result',
  all: 'All villages', lowest: (n) => (n === 1 ? 'The only report so far' : `Lowest value of ${n} villages`),
  approval: 'Approval', waitingForIt: 'Waiting', yourDecision: 'To decide',
  addReports: 'Add reports', download: 'Download result',
  add: 'Add report', open: 'Open report', remove: 'Remove', replace: 'Replace', stop: 'Stop', tryAgain: 'Try again',
  actionOn: (action, name) => `${action}: ${name}`,
  noReport: 'No report yet', notChecked: 'Not checked', before: 'Sent before UEP checked Resolution 283',
  waiting: 'Waiting', checking: 'Checking', keptLong: 'Passed in the last round',
  of: (part, all) => `${part} of ${all}`,
  secondsLeft: (n) => `${n} s left`, minutesLeft: (n) => `${n} min left`,
  uploadingNow: (name) => `Uploading ${name}`, checkingNow: (name) => `Checking ${name}`,
  itemsChecked: (part, all) => `${part} of ${all} items checked`,
  allPassed: (n) => `All ${n} items passed`, passed: (n, all) => `${n} of ${all} items passed`, failed: (n) => `${many(n, 'item')} failed`,
  refused: 'Report not accepted', nothingYet: (n) => `${many(n, 'village')} to report`,
  villagesPassed: (n, all) => `${n} of ${all} ${all === 1 ? 'village' : 'villages'} passed Resolution 283`,
  uploadedBy: (names, at) => `${names.join(', ')}, ${at}`,
  howTo: 'Drop the reports here, or add them. One Excel or ZIP for each village, up to 50 MB.',
  isNot: (item, value, limit) => `${item} is ${value}, needs ${limit}`, noSamples: 'no samples', none: 'None',
  andMore: (n) => `, and ${n} more`,
  about: 'About this check', withNotes: (n) => `About this check, ${many(n, 'note')}`, close: 'Close',
  file: 'Report file', checkedAt: 'Checked (Tehran time)', sentBy: 'Uploaded by', print: 'File fingerprint (SHA-256)', rules: 'Rules',
  missing: 'Not in the reports, so not checked', notes: 'Notes',
  passedWord: 'passed', failedWord: 'failed', notYet: 'not checked yet',
}

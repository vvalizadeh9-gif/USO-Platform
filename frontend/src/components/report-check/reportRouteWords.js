/** Every text of <uep-report-route>, in one place so that it can be translated:
 * `data.words` takes the same keys. */
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`

export const WORDS = {
  items: { level: 'Signal level', quality: 'Signal quality', down: 'Average download', least3: 'Share above 512 kbps', least4: 'Share above 2 Mbps', up: 'Average upload' },
  item: 'Item', needs: 'Needs', atLeast: (limit) => `≥ ${limit}`,
  table: 'Resolution 283 result by village',
  approval: 'Approval', waitingForIt: 'Waiting', yourDecision: 'To decide',
  addReports: 'Add reports', download: 'Download result',
  add: 'Add', open: 'Open', remove: 'Remove', replace: 'Replace', stop: 'Stop', tryAgain: 'Try again',
  actionOn: (action, name) => `${action} the report of ${name}`,
  drop: 'Drop the report here', choose: 'or choose a file', noReport: 'No report', notChecked: 'Not checked', before: 'Sent before UEP checked Resolution 283',
  waiting: 'Waiting', checking: 'Checking', kept: 'Kept', keptLong: 'Passed in the last round',
  of: (part, all) => `${part} of ${all}`,
  secondsLeft: (n) => `${n} s left`, minutesLeft: (n) => `${n} min left`,
  uploadingNow: (name, percent) => `Uploading ${name}, ${percent}%`,
  checkingNow: (name, part, all) => `Checking ${name}, ${part} of ${all}`,
  allPassed: (n) => `All ${n} items passed`, passed: (n, all) => `${n} of ${all} items passed`, failed: (n) => `${many(n, 'item')} failed`,
  refused: 'Report not accepted', nothingYet: (n) => `${many(n, 'village')} to report`,
  villagesPassed: (n, all) => `${n} of ${all} ${all === 1 ? 'village' : 'villages'} passed Resolution 283`,
  uploadedBy: (names, at) => `Uploaded by ${names.join(', ')}, checked ${at}`,
  howTo: 'Add one report for each village: the Excel report or its ZIP, up to 50 MB',
  isNot: (item, value, limit) => `${item} is ${value}, needs ${limit}`, noSamples: 'no samples', none: 'None',
  andMore: (n) => `and ${n} more`,
  file: 'Report file', checkedAt: 'Checked (Tehran time)', sentBy: 'Uploaded by', print: 'File fingerprint (SHA-256)', rules: 'Rules',
  missing: (list) => `Not in the reports, so not checked: ${list}.`,
  passedWord: 'passed', failedWord: 'failed',
}

// The streams a PIP is given for (services/pip_board.py STREAMS). `key` is the
// server's code; `year` is the stream's key in GET /pip/overview.
export const STREAMS = [
  { key: 'DT', year: 'dt', name: 'Drive tests', unit: 'sites' },
  { key: 'ICT', year: 'ict', name: 'ICT', unit: 'villages' },
  { key: 'CRA', year: 'cra', name: 'CRA', unit: 'villages' },
]
export const KEYS = STREAMS.map((s) => s.key)

/** A stream by its code, in any case; drive tests when it is not known. */
export const streamOf = (key) => STREAMS.find((s) => s.key === String(key ?? '').toUpperCase()) ?? STREAMS[0]

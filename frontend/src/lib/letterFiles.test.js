import { describe, expect, it } from 'vitest'
import { ATTACHMENT_RULE, SCAN_RULE, fileError, fileIds, formatBytes, iconFor, ruleFor } from './letterFiles'

const file = (name, size = 10) => ({ name, size })

describe('letter files (UEP-35)', () => {
  it('sends pictures and PDFs to Scan, Excel/CSV/ZIP to Attachments, nothing else', () => {
    for (const n of ['a.pdf', 'b.JPG', 'c.heic', 'd.tiff', 'e.webp']) expect(ruleFor(n)).toBe(SCAN_RULE)
    for (const n of ['a.xls', 'b.xlsx', 'c.csv', 'd.zip']) expect(ruleFor(n)).toBe(ATTACHMENT_RULE)
    for (const n of ['a.rar', 'b.docx', 'noext']) expect(ruleFor(n)).toBeNull()
  })
  it('explains a wrong type, an empty file and one over 20 MB', () => {
    expect(fileError(file('x.rar'), ATTACHMENT_RULE)).toBe('Not accepted here. Use XLS, XLSX, CSV or ZIP.')
    expect(fileError(file('x.pdf', 0), SCAN_RULE)).toBe('The file is empty.')
    expect(fileError(file('x.pdf', 21 * 1024 * 1024), SCAN_RULE)).toBe('21.0 MB is too big. The limit is 20 MB.')
    expect(fileError(file('x.pdf'), SCAN_RULE)).toBeNull()
  })
  it('sizes, icons and ready ids', () => {
    expect(formatBytes(1536)).toBe('2 KB')
    expect(formatBytes(1.25 * 1024 * 1024)).toBe('1.3 MB')
    expect(iconFor('a.pdf')).toBe('document--pdf')
    expect(iconFor('a.png')).toBe('image')
    expect(iconFor('a.zip')).toBe('archive')
    expect(fileIds({ scans: [{ id: 's', status: 'ready' }, { id: 'u', status: 'uploading' }], attachments: [{ id: 'x', status: 'ready' }] })).toEqual(['s', 'x'])
  })
})

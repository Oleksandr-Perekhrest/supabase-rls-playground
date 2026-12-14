import { describe, expect, it } from 'vitest'
import {
  attachmentDisplayName,
  attachmentPath,
  sanitizeFileName,
  validateAttachment,
} from './attachments'

const T = '11111111-1111-4111-8111-111111111111'
const C = '22222222-2222-4222-8222-222222222222'

describe('sanitizeFileName', () => {
  it('replaces unsafe characters and keeps only the basename', () => {
    expect(sanitizeFileName('my report (final).pdf')).toBe('my_report_final_.pdf')
    expect(sanitizeFileName('../../etc/passwd')).toBe('passwd')
    expect(sanitizeFileName('C:\\Users\\x\\photo.png')).toBe('photo.png')
    expect(sanitizeFileName('Звіт.txt')).toBe('_.txt')
    expect(sanitizeFileName('café.png')).toBe('cafe.png')
    expect(sanitizeFileName('.hidden')).toBe('hidden')
    expect(sanitizeFileName('')).toBe('file')
  })

  it('truncates to 100 characters and keeps a short extension', () => {
    expect(sanitizeFileName('a'.repeat(300) + '.png')).toHaveLength(100)
    expect(sanitizeFileName('a'.repeat(300) + '.png').endsWith('.png')).toBe(true)
  })
})

describe('attachmentPath', () => {
  it('builds {team}/{card}/{now}-{name}', () => {
    expect(attachmentPath(T, C, 'a b.png', 1700000000000)).toBe(`${T}/${C}/1700000000000-a_b.png`)
    expect(attachmentPath(T, C, 'x/y.png', 1).split('/')).toHaveLength(3)
  })
})

describe('attachmentDisplayName', () => {
  it('strips the timestamp prefix', () => {
    expect(attachmentDisplayName('1700000000000-a_b.png')).toBe('a_b.png')
  })
})

describe('validateAttachment', () => {
  it('rejects oversize and disallowed types', () => {
    expect(validateAttachment({ size: 1048577, type: 'image/png' })).toBe('File is larger than 1 MB.')
    expect(validateAttachment({ size: 10, type: 'application/zip' })).toBe('This file type is not allowed.')
    expect(validateAttachment({ size: 1048576, type: 'text/plain' })).toBeNull()
  })
})

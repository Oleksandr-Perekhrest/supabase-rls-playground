// Pure helpers for card attachments. Unit-tested: must not import supabase.ts
// (the Storage calls live in cards/attachmentsApi.ts).
export const ATTACHMENT_MAX_BYTES = 1048576
export const ATTACHMENT_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'application/pdf',
  'text/plain',
]

const MAX_NAME_LENGTH = 100
const MAX_EXTENSION_LENGTH = 10

export function sanitizeFileName(name: string): string {
  const base = name.slice(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1)
  let clean = base
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^\.+/, '')
  if (clean.length > MAX_NAME_LENGTH) {
    const dot = clean.lastIndexOf('.')
    const ext = dot > 0 && clean.length - dot <= MAX_EXTENSION_LENGTH ? clean.slice(dot) : ''
    clean = clean.slice(0, MAX_NAME_LENGTH - ext.length) + ext
  }
  return clean === '' ? 'file' : clean
}

export function attachmentPath(teamId: string, cardId: string, fileName: string, now: number): string {
  return `${teamId}/${cardId}/${now}-${sanitizeFileName(fileName)}`
}

export function attachmentDisplayName(objectName: string): string {
  return objectName.replace(/^\d+-/, '')
}

export function validateAttachment(file: { size: number; type: string }): string | null {
  if (file.size > ATTACHMENT_MAX_BYTES) return 'File is larger than 1 MB.'
  if (!ATTACHMENT_MIME_TYPES.includes(file.type)) return 'This file type is not allowed.'
  return null
}

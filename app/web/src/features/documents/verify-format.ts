// SPDX-License-Identifier: Apache-2.0
// Pure helpers of the public verify page: how a SHA-256 and a file are written on screen.

export type FingerprintGroups = [string, string, string, string]

// First 8 and last 8 hex characters as four groups of 4 ("9f2c 81d0 ... 03b7 a71e" once joined). Anything shorter than
// 16 characters is padded with nothing: the groups are simply shorter, so a bad value never throws.
export function fingerprintGroups(hex: string): FingerprintGroups {
  const h = hex.toLowerCase()
  const tail = h.length > 8 ? h.slice(-8) : ''
  return [h.slice(0, 4), h.slice(4, 8), tail.slice(0, 4), tail.slice(4, 8)]
}

// 184 KB, 1,2 MB: Vietnamese decimal comma, whole numbers from 10 MB on.
export function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  const mb = bytes / (1024 * 1024)
  return `${mb < 10 ? mb.toFixed(1).replace('.', ',') : Math.round(mb)} MB`
}

const KIND: Record<string, string> = {
  pdf: 'PDF', doc: 'Word', docx: 'Word', odt: 'Văn bản', rtf: 'Văn bản', txt: 'Văn bản',
  xls: 'Excel', xlsx: 'Excel', ods: 'Bảng tính', csv: 'Bảng tính',
  ppt: 'PowerPoint', pptx: 'PowerPoint', odp: 'Trình chiếu',
  png: 'Ảnh', jpg: 'Ảnh', jpeg: 'Ảnh', webp: 'Ảnh', gif: 'Ảnh',
  zip: 'Nén', rar: 'Nén', '7z': 'Nén',
}

// The kind word and the extension shown on a file tile; an unknown or missing extension is just "Tệp".
export function fileKind(name: string): { label: string; ext: string } {
  const dot = name.lastIndexOf('.')
  const ext = dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : ''
  if (!/^[a-z0-9]{1,5}$/.test(ext)) return { label: 'Tệp', ext: '' }
  return { label: KIND[ext] ?? 'Tệp', ext: ext.toUpperCase() }
}

export const isPdf = (name: string): boolean => fileKind(name).ext === 'PDF'

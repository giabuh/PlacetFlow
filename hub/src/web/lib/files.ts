// SPDX-License-Identifier: Apache-2.0
// Helpers for the upload and listing pages. Limits and messages mirror the server (rules.ts).
import type { EntryStatus, PackFile } from '../../worker/types.ts'

export type StatusTone = 'amber' | 'green' | 'red'
export type StatusInfo = { text: string; tone: StatusTone }

const MAX_FILES = 40, MAX_BYTES = 1024 * 1024
const byteLen = (s: string): number => new TextEncoder().encode(s).length

export async function readPicked(fileList: Iterable<File>): Promise<PackFile[]> {
  const files = [...fileList]
  if (files.length > MAX_FILES) throw new Error(`Gói tối đa ${MAX_FILES} tệp`)
  if (files.reduce((n, f) => n + f.size, 0) > MAX_BYTES) throw new Error('Gói vượt quá 1 MB')
  return Promise.all(files.map(async (f) => ({ name: f.name, content: await f.text() })))
}

export async function mergePicked(existing: PackFile[], fileList: Iterable<File>): Promise<PackFile[]> {
  const incoming = await readPicked(fileList)
  const byName = new Map(existing.map((f) => [f.name, f]))
  for (const f of incoming) byName.set(f.name, f)
  const merged = [...byName.values()]
  if (merged.length > MAX_FILES) throw new Error(`Gói tối đa ${MAX_FILES} tệp`)
  if (merged.reduce((n, f) => n + byteLen(f.content), 0) > MAX_BYTES) throw new Error('Gói vượt quá 1 MB')
  return merged
}

const STATUS: Record<string, StatusInfo> = {
  pending: { text: 'Chờ duyệt', tone: 'amber' },
  approved: { text: 'Đã duyệt', tone: 'green' },
  rejected: { text: 'Bị từ chối', tone: 'red' },
  revoked: { text: 'Đã thu hồi', tone: 'red' },
}
export const statusLabel = (status: EntryStatus | string): StatusInfo => STATUS[status] ?? { text: status, tone: 'amber' }

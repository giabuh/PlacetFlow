// SPDX-License-Identifier: Apache-2.0
// Helpers for the upload and listing pages. Limits and messages mirror the server (rules.ts).
import type { EntryStatus, PackFile } from '../../worker/types.ts'

export type StatusTone = 'wait' | 'good' | 'bad'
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

// application.json and resource.json name themselves; the upload must repeat the same id and version.
export function namedIn(files: PackFile[]): { slug: string; version: string } | null {
  const own = files.find((f) => /^(application|resource)\.json$/i.test(f.name))
  try {
    const { id, version } = JSON.parse(own!.content) as { id?: unknown; version?: unknown }
    return typeof id === 'string' && typeof version === 'string' ? { slug: id, version } : null
  } catch { return null }
}

const STATUS: Record<string, StatusInfo> = {
  pending: { text: 'Chờ duyệt', tone: 'wait' },
  approved: { text: 'Đã duyệt', tone: 'good' },
  rejected: { text: 'Bị từ chối', tone: 'bad' },
  revoked: { text: 'Đã thu hồi', tone: 'bad' },
}
export const statusLabel = (status: EntryStatus | string): StatusInfo => STATUS[status] ?? { text: status, tone: 'wait' }

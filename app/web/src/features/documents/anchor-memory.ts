// SPDX-License-Identifier: Apache-2.0
// What the public verification page remembers about the ledger between visits: the highest ledger head it has seen,
// so a ledger rewritten later no longer matches. Pure functions, no DOM; `storage` is a localStorage-like object or null.
// Declared again here (the web code does not import from server/): see server/documents/anchors.ts.
import type { LedgerAnchor } from '../../../../server/documents/types.ts'

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null | undefined
export type AnchorMemory = LedgerAnchor & { at: string }

const ANCHOR_RE = /^(0|[1-9][0-9]{0,17})\.[0-9a-f]{32}$/
const HASH_RE = /^[0-9a-f]{32}$/

export const MEMORY_KEY = 'placetflow.moc-so'
export const BAD_ANCHOR = 'mốc trên đường dẫn không đúng định dạng'

const validHead = (h: unknown): h is LedgerAnchor => Boolean(h) && Number.isSafeInteger((h as LedgerAnchor).seq) && (h as LedgerAnchor).seq >= 0 && typeof (h as LedgerAnchor).hash === 'string' && HASH_RE.test((h as LedgerAnchor).hash)

// { seq, hash, at } or null (nothing stored, blocked storage, corrupt value).
export function readMemory(storage: StorageLike): AnchorMemory | null {
  try {
    const m = JSON.parse(storage?.getItem(MEMORY_KEY) ?? 'null')
    if (!validHead(m) || typeof (m as AnchorMemory).at !== 'string' || Number.isNaN(new Date((m as AnchorMemory).at).getTime())) return null
    return { seq: m.seq, hash: m.hash, at: (m as AnchorMemory).at }
  } catch {
    return null
  }
}

export function writeMemory(storage: StorageLike, memory: AnchorMemory): void {
  try { storage?.setItem(MEMORY_KEY, JSON.stringify(memory)) } catch { /* private mode: nothing is remembered */ }
}

export function forgetMemory(storage: StorageLike): void {
  try { storage?.removeItem(MEMORY_KEY) } catch { /* nothing to forget */ }
}

// The query the BFF gets: every `moc` of the page address as it came (a repeated or empty one must stay visible so
// the BFF reports it), then `nho` from the memory. Nothing else of the address is forwarded.
export function verifyQuery(search: string, memory: AnchorMemory | null): string {
  const query = new URLSearchParams()
  for (const moc of new URLSearchParams(search).getAll('moc')) query.append('moc', moc)
  if (memory) query.append('nho', `${memory.seq}.${memory.hash}`)
  const text = query.toString()
  return text ? `?${text}` : ''
}

// The memory to write after `result`, or null to keep `current`.
export function nextMemory(current: AnchorMemory | null, result: { status?: string; dau_so?: unknown } | null | undefined, now: Date): AnchorMemory | null {
  if (result?.status === 'khong-xac-minh' || !validHead(result?.dau_so)) return null
  if (current && current.seq > (result!.dau_so as LedgerAnchor).seq) return null
  return { seq: (result!.dau_so as LedgerAnchor).seq, hash: (result!.dau_so as LedgerAnchor).hash, at: now.toISOString() }
}

// The line number and all 32 hex characters, for an anchor text from the address (the reader compares it with the paper,
// so nothing may be cut); a sentence when it is not one.
export function shownAnchor(text: unknown): string {
  if (typeof text !== 'string' || !ANCHOR_RE.test(text)) return BAD_ANCHOR
  const [seq, hash] = text.split('.')
  return `#${seq} · ${hash}`
}

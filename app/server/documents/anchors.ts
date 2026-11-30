// SPDX-License-Identifier: Apache-2.0
// A ledger anchor is "<seq>.<hash32>": the sequence number of the last ledger line and the first
// 32 hex characters (128 bits) of its hash. Printed on every issued paper and carried in its QR link.
import type { LedgerAnchor } from './types.ts'

export const ANCHOR_RE = /^(0|[1-9][0-9]{0,17})\.[0-9a-f]{32}$/

// The anchor of a ledger with no lines.
export const EMPTY_ANCHOR: LedgerAnchor = { seq: 0, hash: '0'.repeat(64) }

// `hash` is the full 64 hex characters of a ledger line; the anchor keeps the first 32.
export const formatAnchor = ({ seq, hash }: LedgerAnchor): string => `${seq}.${hash.slice(0, 32)}`

// Returns { seq, hash } (hash is the 32 hex characters) or null when `text` is not an anchor.
export function parseAnchor(text: unknown): LedgerAnchor | null {
  if (typeof text !== 'string' || !ANCHOR_RE.test(text)) return null
  const [seq, hash] = text.split('.')
  if (Number(seq) > Number.MAX_SAFE_INTEGER) return null
  return { seq: Number(seq), hash }
}

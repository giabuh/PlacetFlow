// SPDX-License-Identifier: Apache-2.0
// The platform's own processes (processes/he-thong/): deployed by deploySystem in every mode, started only by the BFF, and kept
// out of every catalog, the graph and uploads. They name no starter group, which canStart would read as "open to everyone".
export const LIEN_THONG = 'xac-nhan-lien-thong'
export const isStudioKey = (id: string) => /^pf(?:app|sub)-[a-f0-9]{16}(:|$)/.test(id)
export const SYSTEM_PROCESSES = new Set<string>([LIEN_THONG])
// A key or a definition id (key:version:n).
// The process key of a definition id. Flowable falls back to a bare UUID when key:version:uuid exceeds 64 characters (the key
// cap in validate.ts keeps new deployments clear of that); such an id names no key, so null rather than the UUID.
export const keyOf = (definitionId: unknown): string | null => { const id = String(definitionId ?? ''); return id.includes(':') ? id.split(':')[0] || null : null }
export const isSystemProcess = (keyOrId: unknown): boolean => SYSTEM_PROCESSES.has(keyOf(keyOrId) ?? String(keyOrId ?? ''))

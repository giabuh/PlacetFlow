// SPDX-License-Identifier: Apache-2.0
// The request the assistant drafted, handed to the new-request page of this tab once (sessionStorage); storage may be
// blocked, then the form opens empty and nothing breaks. sub: the person it was made for, nobody else gets it. `nhapMoi` notifies an already-open form to load the latest edit.
import { ref } from 'vue'

// requestId: the id the server gave this draft; a draft kept from before it did has none, and the form makes its own.
export type KeptDraft = { key: string; requestId?: string; values: Record<string, unknown>; cau?: string; aiNgoai?: boolean; sub?: string }
export type DraftSource = { key: string; requestId?: string; values?: Record<string, unknown>; aiNgoai?: boolean }

export const NHAP_KEY = 'placetflow.nhap'
export const nhapMoi = ref(0)

export function giuNhap(deNghi: DraftSource, cau: string | undefined, aiNgoai: boolean | undefined, sub: string | undefined): void {
  const ngoai = Boolean(deNghi.aiNgoai || aiNgoai)
  try { sessionStorage.setItem(NHAP_KEY, JSON.stringify({ sub, key: deNghi.key, requestId: deNghi.requestId, values: deNghi.values ?? {}, cau, ...(ngoai && { aiNgoai: true }) })) } catch { /* not kept */ }
  nhapMoi.value++
}

// The draft for this process, taken once; null when none, another process's, or unreadable.
export function layNhap(key: string, sub: string | undefined): KeptDraft | null {
  try {
    const raw = sessionStorage.getItem(NHAP_KEY)
    if (!raw) return null
    const nhap = JSON.parse(raw) as KeptDraft | null
    if (nhap?.sub === sub && nhap?.key !== key) return null
    sessionStorage.removeItem(NHAP_KEY)
    if (!nhap || nhap.sub !== sub) return null
    return nhap.values && typeof nhap.values === 'object' ? nhap : null
  } catch {
    return null
  }
}

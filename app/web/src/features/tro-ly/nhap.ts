// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The request the assistant drafted, handed to the new-request page of this tab once (sessionStorage); storage may be
// blocked, then the form opens empty and nothing breaks. `nhapMoi` notifies an already-open form to load the latest edit.
import { ref } from 'vue'

const KEY = 'placetflow.nhap'
export const nhapMoi = ref(0)

export function giuNhap(deNghi, cau, aiNgoai = false) {
  const ngoai = Boolean(deNghi.aiNgoai || aiNgoai)
  try { sessionStorage.setItem(KEY, JSON.stringify({ key: deNghi.key, values: deNghi.values ?? {}, cau, ...(ngoai && { aiNgoai: true }) })) } catch { /* not kept */ }
  nhapMoi.value++
}

// The draft for this process, taken once; null when none, another process's, or unreadable.
export function layNhap(key) {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return null
    const nhap = JSON.parse(raw)
    if (nhap?.key !== key) return null
    sessionStorage.removeItem(KEY)
    return nhap.values && typeof nhap.values === 'object' ? nhap : null
  } catch {
    return null
  }
}

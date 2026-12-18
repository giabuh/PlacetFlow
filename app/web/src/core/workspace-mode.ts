// SPDX-License-Identifier: Apache-2.0
// PlacetGrowth workspace focus toggle: hides legacy ERP admin modules by default while keeping a 1-click restore switch in Settings.
import { ref } from 'vue'

export const FULL_ERP_STORAGE_KEY = 'placetgrowth-full-erp'

// Legacy HR/finance processes hidden from the default catalog in PlacetGrowth focus mode;
// Đề nghị mua sắm (mua-sam) stays visible for Vision AI quote OCR + VietQR demos.
export const HIDDEN_ERP_PROCESS_KEYS: ReadonlySet<string> = new Set(['nghi-phep', 'tam-ung'])

function readFullErpMode(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(FULL_ERP_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export const fullErpMode = ref<boolean>(readFullErpMode())

export function setFullErpMode(enabled: boolean): void {
  fullErpMode.value = enabled
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(FULL_ERP_STORAGE_KEY, enabled ? '1' : '0')
    }
  } catch {
    // Storage unavailable in private mode; in-memory state still applies for this session.
  }
}

export function filterWorkspaceProcesses<T extends { key?: string }>(processes: readonly T[], fullErp: boolean): T[] {
  if (fullErp) return [...processes]
  return processes.filter((p) => !p.key || !HIDDEN_ERP_PROCESS_KEYS.has(p.key))
}

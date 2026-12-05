// SPDX-License-Identifier: Apache-2.0
// The citizen's own phone remembers the status link of today's number, by service, so opening the service page again
// shows the number and not an empty form (spec section 6, step 6). Only that link is kept: nothing the person typed.
// The kiosk never calls this.
const TEN_O = 'pf-phieu'
type Nho = Record<string, { maXem: string; ngay: string }>

const homNay = (now: number): string => new Date(now + 7 * 3_600_000).toISOString().slice(0, 10) // the Vietnam date
const doc = (kho: Storage): Nho => {
  try { const v: unknown = JSON.parse(kho.getItem(TEN_O) ?? '{}'); return v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Nho : {} } catch { return {} }
}
const ghi = (kho: Storage, nho: Nho): void => { try { kho.setItem(TEN_O, JSON.stringify(nho)) } catch { /* private mode: the page works without memory */ } }

export const khoCuaTrang = (): Storage | null => { try { return globalThis.localStorage ?? null } catch { return null } }

export function nhoPhieu(kho: Storage | null, ma: string, maXem: string, now = Date.now()): void {
  if (kho) ghi(kho, { ...doc(kho), [ma]: { maXem, ngay: homNay(now) } })
}

export function phieuDaNho(kho: Storage | null, ma: string, now = Date.now()): string | null {
  const n = kho ? doc(kho)[ma] : undefined
  return n && n.ngay === homNay(now) && typeof n.maXem === 'string' ? n.maXem : null
}

// A number the server no longer knows (a data reset): forget it under every service, so the service page offers a new one.
export function quenMaXem(kho: Storage | null, maXem: string): void {
  if (kho) ghi(kho, Object.fromEntries(Object.entries(doc(kho)).filter(([, n]) => n.maXem !== maXem)))
}

export function quenPhieu(kho: Storage | null, ma: string): void {
  if (!kho) return
  const { [ma]: _bo, ...con } = doc(kho)
  ghi(kho, con)
}

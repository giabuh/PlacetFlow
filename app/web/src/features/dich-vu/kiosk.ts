// SPDX-License-Identifier: Apache-2.0
// A shared tablet must not keep what the last person typed or show their number to the next one (spec section 6):
// the number screen goes back to the empty form after 20 s without a touch, and a half-filled form empties after 2 min.
export const ROI_SO = 20_000
export const ROI_BIEU_MAU = 120_000

export type DongHo = { hen(f: () => void, ms: number): unknown; huyHen(id: unknown): void }
const THAT: DongHo = { hen: (f, ms) => setTimeout(f, ms), huyHen: (id) => clearTimeout(id as ReturnType<typeof setTimeout>) }

// Calls `khiRoi` once after `ms` without a touch. cham() starts the wait again; dung() ends it.
export function nhanRoi(ms: number, khiRoi: () => void, dongHo: DongHo = THAT): { cham(): void; dung(): void } {
  let id: unknown = null
  const dung = (): void => { dongHo.huyHen(id); id = null }
  const cham = (): void => { dung(); id = dongHo.hen(() => { id = null; khiRoi() }, ms) }
  cham()
  return { cham, dung }
}

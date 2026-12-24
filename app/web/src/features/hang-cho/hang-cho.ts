// SPDX-License-Identifier: Apache-2.0
// Small rules of the counter page (spec section 18.4).
import type { DangGoi, HangCho } from '../../../../server/dich-vu/types.ts'

// The counter's name is a fact about the desk, not the account: it stays on this machine and is asked once.
const TEN_O = 'pf-quay'
export const docQuay = (kho: Storage | null): string => { try { return (kho?.getItem(TEN_O) ?? '').trim().slice(0, 40) } catch { return '' } }
export const ghiQuay = (kho: Storage | null, ten: string): string => {
  const v = ten.trim().slice(0, 40)
  try { kho?.setItem(TEN_O, v) } catch { /* private mode: asked again next time */ }
  return v
}

export const tongCho = (hang: HangCho): number => hang.nhom.reduce((n, g) => n + g.cho, 0)
// How long somebody has waited, as the person at the counter would say it.
export function daCho(taoLuc: string, now = Date.now()): string {
  const phut = Math.floor((now - Date.parse(taoLuc)) / 60_000)
  return !Number.isFinite(phut) ? '' : phut < 1 ? 'vừa tới' : phut < 60 ? `chờ ${phut} phút` : `chờ ${Math.floor(phut / 60)} giờ ${phut % 60 ? `${phut % 60} phút` : ''}`.trim()
}
// Whether the user gets the page at all: a line to call from, or a number they are serving.
export const coHang = (hang: HangCho | null): boolean => !!hang && (hang.nhom.length > 0 || hang.dangGoi !== null)
// "Không đến" closes a citizen's number for good: only after one repeat call, and only where there is a number.
export const duocBaoVang = (d: DangGoi): boolean => d.coPhieu && d.goiLai >= 1
// The reasons a priority mark takes, in the order shown: a copy of the server's LY_DO_UU_TIEN (hang-cho/routes.ts), pinned by a test.
export const LY_DO: [ma: string, ten: string][] = [['nguoi-cao-tuoi', 'Người cao tuổi'], ['khuyet-tat', 'Người khuyết tật'], ['mang-thai', 'Phụ nữ mang thai'], ['tre-nho', 'Trẻ nhỏ'], ['khac', 'Khác']]

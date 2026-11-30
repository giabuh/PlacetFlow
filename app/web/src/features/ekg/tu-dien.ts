// SPDX-License-Identifier: Apache-2.0
// The data dictionary of the integration map as the page shows it (spec D2): the rows with their badge labels, and the
// spent-budget check in one of its three states. Pure: BanDo.vue passes registry.tuDien as it came.
import type { KhaiNiemEntry, NganSachSoSanh } from '../../../../server/ekg/types.ts'

export type TuDienWarn = 'chua-co-goc' | 'nhieu-goc'
const WARN: Record<TuDienWarn, string> = { 'chua-co-goc': 'Chưa có nguồn gốc', 'nhieu-goc': 'Nhiều nguồn cùng nhận là gốc' }

export type TuDienInput<
  K extends { canhBao: TuDienWarn[] } = KhaiNiemEntry,
  N extends { khop: boolean } = NganSachSoSanh,
> = {
  khaiNiem: K[]
  nganSach?: N[] | null
  dongBoLuc?: string | null
}

export type TuDienViewResult<
  K extends { canhBao: TuDienWarn[] } = KhaiNiemEntry,
  N extends { khop: boolean } = NganSachSoSanh,
> = {
  state: 'loi' | 'ok'
  rows: Array<K & { badges: string[] }>
  nganSach: {
    state: 'loi' | 'chua-dong-bo' | 'ok'
    rows: Array<N & { badge: string | null }>
    coLech: boolean
  }
}

export function tuDienView<
  K extends { canhBao: TuDienWarn[] } = KhaiNiemEntry,
  N extends { khop: boolean } = NganSachSoSanh,
>(tuDien: TuDienInput<K, N> | null | undefined): TuDienViewResult<K, N> {
  if (!tuDien) return { state: 'loi', rows: [], nganSach: { state: 'loi', rows: [], coLech: false } }
  const rows = tuDien.khaiNiem.map((k) => ({ ...k, badges: k.canhBao.map((w) => WARN[w]) }))
  const { nganSach, dongBoLuc } = tuDien
  if (!nganSach) return { state: 'ok', rows, nganSach: { state: 'loi', rows: [], coLech: false } }
  if (dongBoLuc == null) return { state: 'ok', rows, nganSach: { state: 'chua-dong-bo', rows: nganSach.map((n) => ({ ...n, badge: null })), coLech: false } }
  const out = nganSach.map((n) => ({ ...n, badge: n.khop ? 'Khớp' : 'Lệch' }))
  return { state: 'ok', rows, nganSach: { state: 'ok', rows: out, coLech: out.some((n) => !n.khop) } }
}

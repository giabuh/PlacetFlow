// SPDX-License-Identifier: Apache-2.0
// The data dictionary of the integration map as the page shows it (spec D2): the rows with their badge labels, and the
// spent-budget check in one of its three states. Pure: CauHinhDuLieu.vue passes registry.tuDien as it came.
import type { KhaiNiemEntry, NganSachSoSanh } from '../../../../server/ekg/types.ts'

export type TuDienWarn = 'chua-co-goc' | 'nhieu-goc'
const WARN: Record<TuDienWarn, string> = { 'chua-co-goc': 'Chưa có nguồn làm chuẩn', 'nhieu-goc': 'Nhiều nguồn cùng làm chuẩn' }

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

export type TuDienNhom<K> = {
  loaiNhan: string
  n: number
  chuaCoGoc: number
  nhieuGoc: boolean
  coQuyTrinh: boolean
  rows: Array<{ ma: string; nhan: string; nguon: Array<{ nhan: string; goc: boolean }>; quyTrinh: string; badges: string[]; src: K }>
}

// The concepts grouped by entity kind (spec §7, C9): per group the count, how many have no master source, the "many masters" flag,
// and per concept its source labels (deduplicated, flagged when one of them is a master) and the processes that read it.
export function nhomTuDien<
  K extends { loaiNhan: string; canhBao: TuDienWarn[]; ma: string; nhan: string; goc: Array<{ view: string }>; nguon: Array<{ view: string; nhan: string }>; quyTrinh: Array<{ ten: string }> },
>(khaiNiem: K[]): TuDienNhom<K>[] {
  const groups = new Map<string, K[]>()
  for (const k of khaiNiem) groups.set(k.loaiNhan, [...(groups.get(k.loaiNhan) ?? []), k])
  return [...groups].sort(([a], [b]) => a.localeCompare(b, 'vi')).map(([loaiNhan, list]) => ({
    loaiNhan,
    n: list.length,
    chuaCoGoc: list.filter((k) => k.canhBao.includes('chua-co-goc')).length,
    nhieuGoc: list.some((k) => k.canhBao.includes('nhieu-goc')),
    coQuyTrinh: list.some((k) => k.quyTrinh.length > 0),
    rows: list.map((k) => {
      const nguon = new Map<string, boolean>()
      for (const s of k.nguon) nguon.set(s.nhan, (nguon.get(s.nhan) ?? false) || k.goc.some((g) => g.view === s.view))
      return {
        ma: k.ma, nhan: k.nhan, src: k,
        nguon: [...nguon].map(([nhan, goc]) => ({ nhan, goc })),
        quyTrinh: [...new Set(k.quyTrinh.map((q) => q.ten))].join(', '),
        badges: k.canhBao.map((w) => WARN[w]),
      }
    }),
  }))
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

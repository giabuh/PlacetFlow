// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The data dictionary of the integration map as the page shows it (spec D2): the rows with their badge labels, and the
// spent-budget check in one of its three states. Pure: BanDo.vue passes registry.tuDien as it came.
const WARN = { 'chua-co-goc': 'Chưa có nguồn gốc', 'nhieu-goc': 'Nhiều nguồn cùng nhận là gốc' }

export function tuDienView(tuDien) {
  if (!tuDien) return { state: 'loi', rows: [], nganSach: { state: 'loi', rows: [], coLech: false } }
  const rows = tuDien.khaiNiem.map((k) => ({ ...k, badges: k.canhBao.map((w) => WARN[w]) }))
  const { nganSach, dongBoLuc } = tuDien
  if (!nganSach) return { state: 'ok', rows, nganSach: { state: 'loi', rows: [], coLech: false } }
  if (dongBoLuc == null) return { state: 'ok', rows, nganSach: { state: 'chua-dong-bo', rows: nganSach.map((n) => ({ ...n, badge: null })), coLech: false } }
  const out = nganSach.map((n) => ({ ...n, badge: n.khop ? 'Khớp' : 'Lệch' }))
  return { state: 'ok', rows, nganSach: { state: 'ok', rows: out, coLech: out.some((n) => !n.khop) } }
}

// SPDX-License-Identifier: Apache-2.0
// Liên thông, luồng ghi: the data change ticket (phiếu thay đổi dữ liệu). A ticket asks the department that owns a source to add
// or change one row: an approved request reached a write block, or a head chose to fix a value that differs from the master.
// DX-OS never writes the row. The owner agrees (or switched on "áp ngay" for tickets from requests), the change goes the way the
// source takes data (mức 1 a task to fix the file and upload it again, mức 2 a task to fix it in the unit's own software, mức 3 a
// signed send to the address IT set, phieu-gui.js), and every sync reads the source again: the new values there close it.
import { normalize } from './concepts.js'
import { T } from './thresholds.js'

const clean = (v) => String(v ?? '').trim()
const DAY = 86_400_000
const OPEN = new Set(['cho-xac-nhan', 'dang-ap-dung', 'da-gui'])

export const maPhieu = (id) => `PT-${String(id).padStart(6, '0')}`
export const mucOf = (isFile, diaChi) => (isFile ? 'tep' : diaChi ? 'ghi' : 'tu-doc')

// HTTPS, or HTTP when the organization allowed it for an internal demo (WEBHOOK_ALLOW_HTTP, as the webhook).
export function receiveUrlOk(url, env = process.env) {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' || (env.WEBHOOK_ALLOW_HTTP === 'true' && u.protocol === 'http:')
  } catch {
    return false
  }
}

// A new value the concept cannot normalize (normalize gives '') is compared as text, so two unusable values never match.
const same = (f, value) => {
  const want = f.khaiNiem ? normalize(f.khaiNiem, f.moi) : ''
  return want ? normalize(f.khaiNiem, value) === want : clean(value) === clean(f.moi)
}
// A ticket is done when the source's row with its key holds every new value; a new row only has to be there.
export const khop = (p, row) => Boolean(row) && (p.thao_tac === 'them' || p.truong.every((f) => same(f, row[f.cot])))

// The ticket a write block makes for one request. concepts: column -> concept of the registered source; old: the row the key
// finds now (only for a change). null when the form left the key empty.
export function tuKhoi(cfg, vars, { pid, task, processKey, source, unit, concepts, old }) {
  const key = clean(vars[cfg.key.from])
  if (!key) return null
  return {
    khoa_van_tay: `ho-so:${pid}:${task}`, view: cfg.view, nguon_nhan: source.nhan, phong_ban: source.phong_ban, don_vi: unit,
    thao_tac: cfg.op, khoa_cot: cfg.key.column, khoa_gia_tri: key,
    truong: cfg.fields.map((f) => ({ cot: f.column, nhan: source.cot?.[f.column]?.nhan ?? f.column,
      cu: cfg.op === 'sua' && old ? clean(old[f.column]) : null, moi: f.from ? clean(vars[f.from]) : f.value, khaiNiem: concepts[f.column] ?? null })),
    ly_do: { loai: 'ho-so', tieuDe: clean(vars.title), quyTrinh: processKey, nguoiGui: clean(vars.initiator), nguoiDuyet: clean(vars.lastApprover) },
    ho_so: pid,
  }
}

// The tickets a conflict decision makes (d: an ekg_de_xuat row; columns: view -> { khoa, cot of the concept, nhan, phong_ban,
// don_vi }). With a master: one for the deviating source. Without: one per record whose value is not the chosen one.
export function tuXungDot(d, { pid, giaTri = null, columns }) {
  const c = d.noi_dung
  const want = c.master ? c.members.find((m) => m.master)?.value : giaTri
  if (want == null) return []
  const wrong = c.master ? c.members.filter((m) => m.view === c.deviating.view) : c.members.filter((m) => m.value !== want)
  return wrong.flatMap((m) => {
    const s = columns.get(m.view)
    if (!s) return []
    return [{
      khoa_van_tay: `xung-dot:${d.id}:${m.view}:${m.id}:${pid}`, view: m.view, nguon_nhan: s.nhan, phong_ban: s.phong_ban, don_vi: s.don_vi,
      thao_tac: 'sua', khoa_cot: s.khoa, khoa_gia_tri: m.id,
      truong: [{ cot: s.cot, nhan: c.conceptLabel, cu: m.value, moi: want, khaiNiem: c.concept }],
      ly_do: { loai: 'xung-dot', tieuDe: c.title, deXuat: d.id, goc: c.master ? { donVi: c.master.unit, phongBan: c.master.department } : null },
      de_xuat_id: d.id, luc: d.tao_luc,
    }]
  })
}

// The exact body signed for mức 3: kept on the ticket, so a retry sends the same bytes.
export const thanGui = (r, { org, url, at }) => JSON.stringify({ id: maPhieu(r.id), event: 'phieu.thay-doi', at, org, data: {
  nguon: r.view, thaoTac: r.thao_tac, khoa: { cot: r.khoa_cot, giaTri: r.khoa_gia_tri },
  truong: r.truong.map((f) => ({ cot: f.cot, cu: f.cu, moi: f.moi })),
  lyDo: { loai: r.ly_do.loai, tieuDe: r.ly_do.tieuDe ?? '',
    link: r.ho_so ? `${url}/#/de-nghi/${encodeURIComponent(r.ho_so)}` : `${url}/#/lien-thong?phieu=${r.id}` } } })

export const viewOf = (r, now = Date.now(), nhatKy = []) => ({
  id: r.id, ma: maPhieu(r.id), view: r.view, nguon: r.nguon_nhan, phongBan: r.phong_ban, donVi: r.don_vi, thaoTac: r.thao_tac,
  khoa: { cot: r.khoa_cot, giaTri: r.khoa_gia_tri }, truong: r.truong, lyDo: r.ly_do, hoSo: r.ho_so, trangThai: r.trang_thai, muc: r.muc,
  taoLuc: r.tao_luc, doiLuc: r.doi_luc, khopLuc: r.khop_luc, khopBan: r.khop_ban, loiNhan: r.loi_nhan, guiLoi: r.gui_loi,
  quaHan: OPEN.has(r.trang_thai) && now - Date.parse(r.tao_luc) >= T.phieuQuaHanDays * DAY,
  nhatKy: nhatKy.map((h) => ({ trangThai: h.trang_thai, boi: h.boi, luc: h.luc, ghiChu: h.ghi_chu })),
})

// The request's history (GET /api/requests/:pid/timeline): when its change reached, or was refused by, the owner's data.
export const phieuEvents = (rows) => rows.map((p) => (p.trang_thai === 'da-khop' ? { at: p.khop_luc, text: `Đã cập nhật vào dữ liệu ${p.phong_ban}` }
  : p.trang_thai === 'tu-choi' ? { at: p.doi_luc, text: `${p.phong_ban} không áp dụng thay đổi vào dữ liệu của mình` }
    : { at: p.tao_luc, text: `Đã gửi thay đổi tới dữ liệu ${p.phong_ban}` }))

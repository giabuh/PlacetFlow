// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// What the decision black box and the organization-by-date screens show, as plain functions of the BFF answers
// (GET /api/hop-den, /api/hop-den/:seq, /api/theo-ngay, and `seals` of a request's timeline).
import { money } from '../../core/format.ts'
import { t } from '../../core/terms.ts'

const DECISION = { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' }
export const decisionLabel = (d) => DECISION[d] ?? String(d ?? '')

// The three lines of a record's check, in the order the screen lists them.
export const checkLines = (check) => [
  { text: 'Nội dung khớp mã băm', ok: check?.bamKhop === true },
  { text: 'Khớp sổ ghi', ok: check?.soKhop === true },
  { text: 'Chuỗi sổ ghi nguyên vẹn', ok: check?.chuoiKhop === true },
]
export const checkOk = (check) => checkLines(check).every((l) => l.ok)
// The anchor a person can write down: the ledger line and its full hash, which is what api.check_anchors needs.
export const anchor = (check) => `dòng ${check?.dauSo?.seq} · ${String(check?.dauSo?.hash ?? '')}`

// The sealed factor texts say "bạn" for the decider; a viewer who is not the decider is told who that is.
export const deciderNote = (by, viewer) =>
  by && viewer !== by.username ? `"Bạn" trong các dòng dưới là ${by.name || by.username}, người đã quyết định.` : ''

export const sealBadge = (seal) => (seal.ok ? { text: 'Đã niêm phong', tone: 'good' } : { text: 'Niêm phong không khớp', tone: 'bad' })

// A seal is written right after the decision it seals, so a done step takes the unused seal with the same decision
// nearest in time within a minute of it (steps in order, so earlier steps pick first); the timeline carries no other link.
// Aligned with `steps`: a seal or null.
const WINDOW_MS = 60_000
export function sealsByStep(steps, seals = []) {
  const used = new Set()
  return steps.map((s) => {
    if (s.state !== 'done' || !s.decision || !s.at) return null
    const gap = (x) => Math.abs(Date.parse(x.at) - Date.parse(s.at))
    const hit = seals.filter((x) => !used.has(x.seq) && x.decision === s.decision && gap(x) <= WINDOW_MS).sort((a, b) => gap(a) - gap(b) || a.seq - b.seq)[0]
    if (hit) used.add(hit.seq)
    return hit ?? null
  })
}
// Seals no step claims: a mismatch among them is a tamper signal that must not be dropped.
export function unmatchedSeals(steps, seals = []) {
  const taken = new Set(sealsByStep(steps, seals).filter(Boolean).map((x) => x.seq))
  return seals.filter((x) => !taken.has(x.seq) && !x.ok)
}

// yyyy-mm-dd (or an ISO time) → dd/mm/yyyy without a time zone shift: the text is already a Vietnam date.
const dmy = (s) => String(s ?? '').slice(0, 10).split('-').reverse().join('/')
const figures = (u) => (u ? { hanMuc: u.han_muc, daDuyet: u.da_duyet, dangCho: u.dang_cho, soDeNghi: u.so_de_nghi } : null)

// Units of both days joined by `unit`: the chosen day's order first, units that exist only today after them.
export function unitRows(ngay, homNay) {
  const now = new Map((homNay?.don_vi ?? []).map((u) => [u.unit, u]))
  const then = ngay?.don_vi ?? []
  const row = (a, b) => ({
    unit: (a ?? b).unit, label: (a ?? b).label, head: a ? a.head_label ?? a.head ?? null : null, headNow: b ? b.head_label ?? b.head ?? null : null,
    then: figures(a), now: figures(b),
    note: a?.tu_ngay && String(a.tu_ngay).slice(0, 10) > String(ngay.ngay) ? `chưa ghi nhận trước ${dmy(a.tu_ngay)}` : '',
  })
  const known = new Set(then.map((u) => u.unit))
  return [...then.map((u) => row(u, now.get(u.unit))), ...[...now.values()].filter((u) => !known.has(u.unit)).map((u) => row(null, u))]
}

// One day's figures of a unit in a line; every figure the viewer may not read (null) is a dash.
const n = (v) => (v === null || v === undefined ? '—' : v)
export const figureLine = (f) => (f ? `Hạn mức ${money(f.hanMuc ?? NaN)} · đã duyệt ${money(f.daDuyet ?? NaN)} · đang chờ ${money(f.dangCho ?? NaN)} · ${n(f.soDeNghi)} ${t('deNghi')}` : '—')

// A change of the organization since the chosen day, in one line: only the fields that differ. truoc/sau are the node's
// fields (Unit { label, head }, Budget { limit, headThreshold }, Process { label, version }) or null when it did not exist.
const FIELDS = {
  Unit: [['label', 'Tên'], ['head', 'Trưởng']],
  Budget: [['limit', 'Hạn mức', true], ['headThreshold', 'Ngưỡng trưởng đơn vị', true]],
  Process: [['label', 'Tên'], ['version', 'Phiên bản']],
}
export function changeText(c) {
  const fields = FIELDS[c.kind] ?? [['label', 'Tên']]
  const show = (v, money_) => (v === null || v === undefined ? '—' : money_ ? money(v) : v)
  if (!c.truoc && c.sau) return `Mới ghi nhận: ${fields.map(([f, name, m]) => `${name} ${show(c.sau[f], m)}`).join('; ')}`
  if (c.truoc && !c.sau) return 'Đã gỡ'
  const parts = fields.filter(([f]) => (c.truoc?.[f] ?? null) !== (c.sau?.[f] ?? null)).map(([f, name, m]) => `${name}: ${show(c.truoc[f], m)} → ${show(c.sau[f], m)}`)
  return parts.join('; ') || 'Không đổi'
}

// The clauses sealed with a record: 'cu' = sealed before the field existed, 'loi' = they could not be read then, 'trong' = none linked.
export const canCuView = (body) => {
  if (body?.quyCheLoi) return { state: 'loi', clauses: [] }
  if (!Array.isArray(body?.quyChe)) return { state: 'cu', clauses: [] }
  return { state: body.quyChe.length ? 'ok' : 'trong', clauses: body.quyChe }
}

// Evidence of a device step (spec §4.5): when the passkey was confirmed (auth_time is in seconds) and, per device field, what was sealed.
export const passkeyAt = (x) => (Number.isFinite(x?.authTime) ? new Date(x.authTime * 1000).toISOString() : null)
const KIND = { photo: 'Ảnh', signature: 'Nét ký tay', location: 'Vị trí', scan: 'Mã quét' }
export const deviceLines = (thietBi) => Object.entries(thietBi ?? {}).map(([id, v]) => ({
  id,
  text: `${KIND[v?.kind] ?? 'Giá trị'}: ${v?.loi ? 'không đọc được lúc niêm phong' : Array.isArray(v?.sha256) ? `${v.sha256.length} mã băm` : v?.value ?? ''}`,
}))

// One line under a sealed decision: made through the MCP door, or only prepared by the assistant (body.troLy, spec "Trace").
export const troLyNote = (body) => (!body?.troLy ? '' : body.troLy.kenh === 'mcp' ? 'Quyết định qua MCP' : 'Trợ lý chuẩn bị')

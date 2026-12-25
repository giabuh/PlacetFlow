// SPDX-License-Identifier: Apache-2.0
// What the decision log and the organization-by-date screens show, as plain functions of the BFF answers
// (GET /api/hop-den, /api/hop-den/:seq, /api/theo-ngay, and `seals` of a request's timeline).
import type { CanCuClause, HienThi, HopDenDetailResponse, RequestSeal, TheoNgayResponse } from '../../../../server/ekg/types.ts'
import { money } from '../../core/format.ts'
import { T, t } from '../../core/terms.ts'

export type SealCheckInput = {
  bamKhop?: boolean
  soKhop?: boolean
  chuoiKhop?: boolean
  dauSo?: unknown
} | null | undefined

export type TimelineStepLike = {
  state?: string
  decision?: string | null
  at?: string | null
}

export type UnitFigures = {
  hanMuc: number | null | undefined
  daDuyet: number | null | undefined
  dangCho: number | null | undefined
  soDeNghi: number | null | undefined
}

export type TheoNgayUnit = {
  unit: string
  label: string
  head?: string | null
  head_label?: string | null
  han_muc?: number | null
  da_duyet?: number | null
  dang_cho?: number | null
  so_de_nghi?: number | null
  tu_ngay?: string | null
}

export type TheoNgayChange = {
  key?: string
  at?: string
  label?: string
  kind: string
  truoc: Record<string, unknown> | null
  sau: Record<string, unknown> | null
}

export type TheoNgayDay = {
  ngay: string
  don_vi?: TheoNgayUnit[]
  thay_doi?: TheoNgayChange[]
}

export type TheoNgayData = Omit<TheoNgayResponse, 'ngay' | 'homNay'> & {
  ngay: TheoNgayDay
  homNay: TheoNgayDay
}

export type UnitComparisonRow = {
  unit: string
  label: string
  head: string | null
  headNow: string | null
  then: UnitFigures | null
  now: UnitFigures | null
  note: string
}

export type CanCuViewResult =
  | { state: 'ok'; clauses: CanCuClause[] }
  | { state: 'trong' | 'cu' | 'loi'; clauses: CanCuClause[] }

const DECISION: Record<string, string> = { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' }
export const DECISIONS = Object.keys(DECISION)
export const decisionTone = (d: string | null | undefined): string => ({ duyet: 'good', 'tu-choi': 'bad', 'bo-sung': 'wait' })[d as string] ?? 'neutral'
export const decisionLabel = (d: string | null | undefined): string => DECISION[d as string] ?? String(d ?? '')

// The three lines of a record's check, in the order the screen lists them.
export const checkLines = (check: SealCheckInput): Array<{ text: string; ok: boolean }> => [
  { text: 'Nội dung không đổi từ lúc quyết định', ok: check?.bamKhop === true },
  { text: 'Khớp với dòng đã ghi trong sổ', ok: check?.soKhop === true },
  { text: 'Các dòng trước đó trong sổ cũng không bị sửa', ok: check?.chuoiKhop === true },
]
export const checkOk = (check: SealCheckInput): boolean => checkLines(check).every((l) => l.ok)
// The anchor a person can write down: the ledger line and its full hash, which is what api.check_anchors needs.
export const anchor = (check: SealCheckInput): string => `dòng ${(check?.dauSo as { seq?: number; hash?: string } | null | undefined)?.seq} · ${String((check?.dauSo as { seq?: number; hash?: string } | null | undefined)?.hash ?? '')}`

// The sealed factor texts say "bạn" for the decider; a viewer who is not the decider is told who that is.
export const deciderNote = (by: { username: string; name?: string | null } | null | undefined, viewer: string | null | undefined): string =>
  by && viewer !== by.username ? `"Bạn" trong các dòng dưới là ${by.name || by.username}, người đã quyết định.` : ''

// Whether the suggestion was followed, naming both sides when it was not.
export const followText = (muc: string, decision: string, follows: boolean): string =>
  (follows ? `${T('nguoiDuyet')} đã làm theo gợi ý.` : `Gợi ý là ${muc === 'chan' ? 'yêu cầu bổ sung' : 'duyệt'}, ${t('nguoiDuyet')} đã ${decisionLabel(decision).toLowerCase()}.`)

// What stands under the decision: the amount, the rule that failed, and what the decider wrote (D70). Older records hold the amount only.
export function recordFacts(body: { request?: { amount?: number | null }; yKien?: string; ngoaiLe?: string; quyTac?: { dat: boolean; lyDo: string[] } } | null | undefined, decision: string): Array<{ name: string; text: string }> {
  const amount = Number(body?.request?.amount), broken = body?.quyTac?.dat === false
  return [
    ...(amount > 0 ? [{ name: 'Số tiền', text: money(amount) }] : []),
    ...(broken ? [{ name: 'Không đạt quy tắc', text: [body!.quyTac!.lyDo.join('; ') || 'Không ghi rõ điều nào', decision === 'duyet' && 'vẫn được duyệt'].filter(Boolean).join(', ') }] : []),
    ...(body?.ngoaiLe ? [{ name: 'Lý do vẫn duyệt', text: body.ngoaiLe }] : []),
    ...(body?.yKien ? [{ name: decision === 'tu-choi' ? 'Lý do từ chối' : decision === 'bo-sung' ? 'Cần bổ sung' : 'Ý kiến', text: body.yKien }] : []),
  ]
}

export const sealBadge = (seal: { ok: boolean }): { text: string; tone: string } => (seal.ok ? { text: 'Bản ghi còn nguyên', tone: 'good' } : { text: 'Bản ghi không khớp', tone: 'bad' })

// A seal is written right after the decision it seals, so a done step takes the unused seal with the same decision
// nearest in time within a minute of it (steps in order, so earlier steps pick first); the timeline carries no other link.
// Aligned with `steps`: a seal or null.
const WINDOW_MS = 60_000
export function sealsByStep<S extends RequestSeal>(steps: TimelineStepLike[], seals: S[] = []): Array<S | null> {
  const used = new Set<number>()
  return steps.map((s) => {
    if (s.state !== 'done' || !s.decision || !s.at) return null
    const gap = (x: S) => Math.abs(Date.parse(x.at) - Date.parse(s.at!))
    const hit = seals.filter((x) => !used.has(x.seq) && x.decision === s.decision && gap(x) <= WINDOW_MS).sort((a, b) => gap(a) - gap(b) || a.seq - b.seq)[0]
    if (hit) used.add(hit.seq)
    return hit ?? null
  })
}
// Seals no step claims: a mismatch among them is a tamper signal that must not be dropped.
export function unmatchedSeals<S extends RequestSeal>(steps: TimelineStepLike[], seals: S[] = []): S[] {
  const taken = new Set(sealsByStep(steps, seals).filter(Boolean).map((x) => x!.seq))
  return seals.filter((x) => !taken.has(x.seq) && !x.ok)
}

// yyyy-mm-dd (or an ISO time) → dd/mm/yyyy without a time zone shift: the text is already a Vietnam date.
const dmy = (s: unknown): string => String(s ?? '').slice(0, 10).split('-').reverse().join('/')
const figures = (u: TheoNgayUnit | null | undefined): UnitFigures | null => (u ? { hanMuc: u.han_muc, daDuyet: u.da_duyet, dangCho: u.dang_cho, soDeNghi: u.so_de_nghi } : null)

// Units of both days joined by `unit`: the chosen day's order first, units that exist only today after them.
export function unitRows(ngay: TheoNgayDay | null | undefined, homNay: TheoNgayDay | null | undefined): UnitComparisonRow[] {
  const now = new Map((homNay?.don_vi ?? []).map((u) => [u.unit, u]))
  const then = ngay?.don_vi ?? []
  const row = (a: TheoNgayUnit | null | undefined, b: TheoNgayUnit | null | undefined): UnitComparisonRow => ({
    unit: (a ?? b)!.unit, label: (a ?? b)!.label, head: a ? a.head_label ?? a.head ?? null : null, headNow: b ? b.head_label ?? b.head ?? null : null,
    then: figures(a), now: figures(b),
    note: a?.tu_ngay && String(a.tu_ngay).slice(0, 10) > String(ngay!.ngay) ? `chưa ghi nhận trước ${dmy(a.tu_ngay)}` : '',
  })
  const known = new Set(then.map((u) => u.unit))
  return [...then.map((u) => row(u, now.get(u.unit))), ...[...now.values()].filter((u) => !known.has(u.unit)).map((u) => row(null, u))]
}

// One day's figures of a unit in a line; every figure the viewer may not read (null) is a dash.
const n = (v: unknown): unknown => (v === null || v === undefined ? '—' : v)
export const figureLine = (f: UnitFigures | null | undefined): string => (f ? `Hạn mức ${money(f.hanMuc ?? NaN)} · đã duyệt ${money(f.daDuyet ?? NaN)} · đang chờ ${money(f.dangCho ?? NaN)} · ${n(f.soDeNghi)} ${t('deNghi')}` : '—')

// A change of the organization since the chosen day, in one line: only the fields that differ. truoc/sau are the node's
// fields (Unit { label, head }, Budget { limit, headThreshold }, Process { label, version }) or null when it did not exist.
const FIELDS: Record<string, Array<[string, string, boolean?]>> = {
  Unit: [['label', 'Tên'], ['head', 'Vai trò duyệt']],
  Budget: [['limit', 'Hạn mức', true], ['headThreshold', 'Mức trưởng phòng được duyệt', true]],
  Process: [['label', 'Tên'], ['version', 'Phiên bản']],
}
export function changeText(c: TheoNgayChange): string {
  const fields = FIELDS[c.kind] ?? [['label', 'Tên']]
  const show = (v: unknown, money_?: boolean): unknown => (v === null || v === undefined ? '—' : money_ ? money(v) : v)
  if (!c.truoc && c.sau) return `Mới ghi nhận: ${fields.map(([f, name, m]) => `${name} ${show(c.sau![f], m)}`).join('; ')}`
  if (c.truoc && !c.sau) return 'Đã gỡ'
  const parts = fields.filter(([f]) => (c.truoc?.[f] ?? null) !== (c.sau?.[f] ?? null)).map(([f, name, m]) => `${name}: ${show(c.truoc![f], m)} → ${show(c.sau![f], m)}`)
  return parts.join('; ') || 'Không đổi'
}

// The clauses sealed with a record: 'cu' = sealed before the field existed, 'loi' = they could not be read then, 'trong' = none linked.
export const canCuView = (body: HopDenDetailResponse['body'] | null | undefined): CanCuViewResult => {
  if (body?.quyCheLoi) return { state: 'loi', clauses: [] }
  if (!Array.isArray(body?.quyChe)) return { state: 'cu', clauses: [] }
  return { state: body.quyChe.length ? 'ok' : 'trong', clauses: body.quyChe as CanCuClause[] }
}

// Evidence of a device step (spec §4.5): when the passkey was confirmed (auth_time is in seconds) and, per device field, what was sealed.
export const passkeyAt = (x: unknown): string | null => (Number.isFinite((x as { authTime?: number } | null | undefined)?.authTime) ? new Date((x as { authTime: number }).authTime * 1000).toISOString() : null)
const KIND: Record<string, string> = { photo: 'Ảnh', signature: 'Nét ký tay', location: 'Vị trí', scan: 'Mã quét' }
export const deviceLines = (thietBi: unknown): Array<{ id: string; text: string }> => Object.entries(thietBi as Record<string, { kind?: string; loi?: unknown; sha256?: unknown[]; value?: unknown } | undefined> ?? {}).map(([id, v]) => ({
  id,
  text: `${KIND[v?.kind as string] ?? 'Giá trị'}: ${v?.loi ? 'không đọc được lúc quyết định' : Array.isArray(v?.sha256) ? `${v.sha256.length} tệp` : v?.value ?? ''}`,
}))

// What of the impact was on the decider's screen (body.hienThi). A record sealed before this was kept says nothing about it.
const HIEN_THI: Record<HienThi, string> = {
  'da-hien': 'Bảng tác động dưới đây đã có trên trang hồ sơ lúc quyết định.',
  'chua-hien': 'Lúc quyết định, bảng tác động chưa hiện trên màn hình.',
  'khong-khop': 'Không đối chiếu được số liệu đã hiện trên màn hình lúc quyết định.',
  'khong-ro': 'Quyết định không đi từ trang hồ sơ, nên không ghi nhận đã xem bảng tác động.',
}
export const hienThiText = (body: { hienThi?: HienThi; impact?: unknown; tinhToan?: unknown } | null | undefined): string => {
  const said = HIEN_THI[body?.hienThi as HienThi] ?? ''
  return said && !body!.impact && body!.tinhToan ? `${said} Số liệu dưới đây do hệ thống tính lúc đó.` : said
}
// The same for a row of the list, where the level would stand.
export const HIEN_THI_LIST: Record<string, string> = { 'chua-hien': 'Chưa hiện', 'khong-khop': 'Không đối chiếu được', 'khong-ro': 'Không ghi nhận' }

// One line under a sealed decision: made through the MCP door, or only prepared by the assistant (body.troLy, spec "Trace").
export const troLyNote = (body: { troLy?: { kenh?: string; [key: string]: unknown } | null } | null | undefined): string => (!body?.troLy ? '' : body.troLy.kenh === 'mcp' ? 'Quyết định qua trợ lý AI bên ngoài.' : 'Trợ lý chuẩn bị, người quyết định xác nhận.')

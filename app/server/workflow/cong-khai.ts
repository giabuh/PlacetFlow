// SPDX-License-Identifier: Apache-2.0
// The four switches of a process (spec 2026-12-05 dich-vu-cong-khai, section 3) as they sit in the BPMN: data objects
// congKhai, hangCho, caNhan and luuTru, and two userTask attributes. Like the readers in bpmn.ts these never throw: an
// absent or unreadable declaration is "off", and the canvas read and the package validator say why.

export const HANG_CHO = 'hang-cho'
export const UU_TIEN_EXPR = '${uuTien}'
export const UU_TIEN_THUONG = 50
export const UU_TIEN_UU_TIEN = 60 // a task at or above this is in the priority class
export type CongKhai = { ma: string; tienTo: string; gioMo: string; gioDong: string; tranTuXa: number; xenKe: number }
export const CONG_KHAI_DEFAULTS = { gioMo: '07:30', gioDong: '17:00', tranTuXa: 100, xenKe: 2 } as const
// among: the lines a variable-group step can land in, when they are known (the group values of the rule table that sets the variable).
export type NhomBuoc = { groups: string[] } | { from: string; among?: string[] }
export type HangChoMap = Record<string, NhomBuoc>
export type Extract = { id: string; from: number; to: number; type: 'string' | 'long' }
export type Personal = { mode: 'hash' | 'mask'; kind?: 'cccd'; format?: { chars: 'digits' | 'alnum'; min: number; max: number }; extract?: Extract[]; identity?: true }
export type PersonalMap = Record<string, Personal>

export const MA = /^[a-z0-9]+(-[a-z0-9]+)*$/
export const TIEN_TO = /^[A-Z]{1,2}$/
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
const GROUP = /^[a-z0-9-]+$/
// Local, like IDENT in validate.ts: validate.ts will import this file, and an import back would be a cycle.
const NAME = /^[a-zA-Z_][a-zA-Z0-9_]*$/
type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v)
const only = (o: Obj, keys: string[]): boolean => Object.keys(o).every((k) => keys.includes(k))
export const int = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max
const json = (text: string | undefined): unknown => { if (text === undefined) return undefined; try { return JSON.parse(text) } catch { return null } }

export const isCongKhai = (o: unknown): o is CongKhai => isObj(o) && only(o, ['ma', 'tienTo', 'gioMo', 'gioDong', 'tranTuXa', 'xenKe'])
  && typeof o.ma === 'string' && o.ma.length <= 40 && MA.test(o.ma) && typeof o.tienTo === 'string' && TIEN_TO.test(o.tienTo)
  && typeof o.gioMo === 'string' && HHMM.test(o.gioMo) && typeof o.gioDong === 'string' && HHMM.test(o.gioDong) && o.gioMo < o.gioDong
  && int(o.tranTuXa, 0, 5000) && int(o.xenKe, 1, 10)

const isNhom = (v: unknown): v is NhomBuoc => isObj(v) && (
  (only(v, ['groups']) && Array.isArray(v.groups) && v.groups.length > 0 && v.groups.every((g) => typeof g === 'string' && GROUP.test(g)))
  || (only(v, ['from', 'among']) && typeof v.from === 'string' && NAME.test(v.from)
    && (v.among === undefined || (Array.isArray(v.among) && v.among.length > 0 && v.among.every((g) => typeof g === 'string' && GROUP.test(g))))))
export const isHangCho = (o: unknown): o is HangChoMap => isObj(o) && Object.values(o).every(isNhom)

const isExtract = (e: unknown): e is Extract => isObj(e) && only(e, ['id', 'from', 'to', 'type']) && typeof e.id === 'string' && NAME.test(e.id)
  && int(e.from, 1, 64) && int(e.to, 1, 64) && e.from <= e.to && (e.type === 'string' || e.type === 'long')
export const isPersonal = (p: unknown): p is Personal => isObj(p) && only(p, ['mode', 'kind', 'format', 'extract', 'identity'])
  && (p.mode === 'hash' || p.mode === 'mask') && (p.kind === undefined || p.kind === 'cccd')
  && (p.format === undefined || (isObj(p.format) && only(p.format, ['chars', 'min', 'max']) && (p.format.chars === 'digits' || p.format.chars === 'alnum')
    && int(p.format.min, 1, 64) && int(p.format.max, 1, 64) && p.format.min <= p.format.max))
  && (p.extract === undefined || (Array.isArray(p.extract) && p.extract.length <= 6 && p.extract.every(isExtract)))
  && (p.identity === undefined || p.identity === true)
export const isPersonalMap = (o: unknown): o is PersonalMap => isObj(o) && Object.keys(o).every((k) => NAME.test(k)) && Object.values(o).every(isPersonal)

export const congKhaiOf = (config: Record<string, string>): CongKhai | null => { const o = json(config.congKhai); return isCongKhai(o) ? o : null }
export const hangChoOf = (config: Record<string, string>): HangChoMap => { const o = json(config.hangCho); return isHangCho(o) ? o : {} }
export const personalOf = (config: Record<string, string>): PersonalMap => { const o = json(config.caNhan); return isPersonalMap(o) ? o : {} }
export const luuTruOf = (config: Record<string, string>): number | null => {
  const n = /^\d{1,4}$/.test(config.luuTru ?? '') ? Number(config.luuTru) : NaN
  return int(n, 1, 3650) ? n : null
}
// One key order for every writer, so graph -> BPMN -> graph is lossless.
export const canonCongKhai = (c: CongKhai): CongKhai => ({ ma: c.ma, tienTo: c.tienTo, gioMo: c.gioMo, gioDong: c.gioDong, tranTuXa: c.tranTuXa, xenKe: c.xenKe })
export const canonPersonal = (p: Personal): Personal => ({ mode: p.mode, ...(p.kind && { kind: p.kind }), ...(p.format && { format: { chars: p.format.chars, min: p.format.min, max: p.format.max } }),
  ...(p.extract && { extract: p.extract.map((e) => ({ id: e.id, from: e.from, to: e.to, type: e.type })) }), ...(p.identity && { identity: true as const }) })

// Names the BFF and the intake write themselves; a form field of one of these names could overwrite them.
export const RESERVED_SWITCH = /^(uuTien|soPhieu)$/
export type SwitchInput = {
  congKhai: unknown; hangCho: unknown; caNhan: unknown; luuTru: unknown
  starters: string[] | null
  startFields: { id: string; type: string; hint?: string }[]
  dispatched: string[]
  blocks: string[]
  otherFieldIds: string[]
}
export type SwitchProblem = { severity: 'error' | 'warning'; code: string; message: string; field?: string; node?: string }
const PUBLIC_TYPES = ['string', 'long', 'date', 'enum']
const KEEPS_OUTSIDE = ['approval', 'revise', 'issue', 'write', 'screening', 'passkey']

// The content rules of the four declarations (spec section 11), shared by the canvas checks and the package validator
// so a hand-written pack file and a drawn process are held to the same thing. Order of the result is the order below.
export function switchProblems(i: SwitchInput): SwitchProblem[] {
  const out: SwitchProblem[] = []
  const err = (code: string, message: string, keys: Partial<SwitchProblem> = {}) => { out.push({ severity: 'error', code, message, ...keys }) }
  const warn = (code: string, message: string, keys: Partial<SwitchProblem> = {}) => { out.push({ severity: 'warning', code, message, ...keys }) }
  const has = (b: string) => i.blocks.includes(b)

  if (i.hangCho !== undefined && !isHangCho(i.hangCho)) err('hang-cho-doc', 'Khai báo bước gọi số (hangCho) không đọc được')
  else if (Object.keys((i.hangCho ?? {}) as object).sort().join() !== [...i.dispatched].sort().join()) err('hang-cho-lech', 'Khai báo bước gọi số (hangCho) không khớp với các bước mang dấu gọi số')

  let personal: PersonalMap = {}
  if (i.caNhan !== undefined && !isPersonalMap(i.caNhan)) err('ca-nhan-doc', 'Thiết lập dữ liệu cá nhân (caNhan) không đọc được')
  else personal = (i.caNhan ?? {}) as PersonalMap
  const fieldIds = new Set([...i.startFields.map((f) => f.id), ...i.otherFieldIds])
  const made = new Set<string>()
  for (const [id, p] of Object.entries(personal)) {
    const f = i.startFields.find((x) => x.id === id)
    if (!f) { err('ca-nhan-truong', `Thiết lập dữ liệu cá nhân trỏ tới mục "${id}" không có ở biểu mẫu bắt đầu`, { field: id }); continue }
    if (f.type !== 'string') err('ca-nhan-kieu', `Mục "${id}" phải là mục chữ mới đặt được dữ liệu cá nhân`, { field: id })
    if (p.identity && p.mode !== 'hash') err('ca-nhan-dinh-danh', `Mục "${id}" phải ở chế độ băm mới làm định danh được`, { field: id })
    if (p.kind === 'cccd' && (p.mode !== 'hash' || p.format || p.extract)) err('ca-nhan-cccd', `Mục "${id}" kiểu căn cước công dân không nhận thêm định dạng hay phần trích`, { field: id })
    const extract = p.extract ?? []
    if (extract.reduce((n, e) => n + e.to - e.from + 1, 0) > 6) err('ca-nhan-trich-dai', `Mục "${id}" trích tối đa 6 ký tự`, { field: id })
    if (extract.length && !p.format) err('ca-nhan-trich-dinh-dang', `Mục "${id}" cần định dạng trước khi trích`, { field: id })
    else if (extract.some((e) => e.to > p.format!.min)) err('ca-nhan-trich-ngoai', `Phần trích của mục "${id}" vượt quá độ dài tối thiểu của giá trị`, { field: id })
    const names = [...(p.mode === 'hash' ? [`${id}_bam`] : []), ...(p.kind === 'cccd' ? [`${id}_namSinh`, `${id}_tuoi`, `${id}_gioiTinh`] : []), ...extract.map((e) => e.id)]
    for (const n of names) {
      if (fieldIds.has(n) || made.has(n)) err('ca-nhan-trung-ten', `Mục "${id}" sinh ra biến "${n}" trùng với một mục hoặc biến khác`, { field: id })
      made.add(n)
    }
  }
  const identities = Object.values(personal).filter((p) => p.identity).length
  if (identities > 1) err('ca-nhan-nhieu-dinh-danh', 'Chỉ một mục được đánh dấu là định danh')
  if (Object.keys(personal).length && has('revise')) err('ca-nhan-bo-sung', 'Quy trình có dữ liệu cá nhân chưa dùng được bước bổ sung')
  // Only where a switch is on: a process that uses none of this keeps every field name it has today. The derived names
  // (<field>_bam and the rest) need no list of their own: ca-nhan-trung-ten above catches a real collision.
  if (i.congKhai !== undefined || i.hangCho !== undefined || i.caNhan !== undefined) {
    for (const id of fieldIds) if (RESERVED_SWITCH.test(id)) err('ten-danh-rieng', `Mục "${id}" dùng tên dành riêng của hệ thống`, { field: id })
  }

  if (i.congKhai !== undefined) {
    if (!isCongKhai(i.congKhai)) err('cong-khai-doc', 'Thiết lập công khai không hợp lệ: kiểm tra mã dịch vụ, tiền tố, giờ nhận số, trần lấy từ xa và tỉ lệ xen kẽ')
    if (!i.starters?.length) err('cong-khai-nhom', 'Quy trình công khai cần ít nhất một nhóm được cấp số tại chỗ')
    if (!i.dispatched.length) err('cong-khai-goi-so', 'Quy trình công khai cần ít nhất một bước gọi theo số thứ tự')
    if (identities !== 1) err('cong-khai-dinh-danh', 'Quy trình công khai cần đúng một mục định danh')
    if (has('revise')) err('cong-khai-bo-sung', 'Quy trình công khai chưa dùng được bước bổ sung')
    for (const f of i.startFields) if (!PUBLIC_TYPES.includes(f.type)) err('cong-khai-kieu-muc', `Mục "${f.id}" có kiểu chưa dùng được trên biểu mẫu công khai`, { field: f.id })
    if (i.startFields.length > 4) warn('cong-khai-nhieu-muc', 'Biểu mẫu công khai có hơn 4 mục: người lớn tuổi sẽ khó điền')
    for (const f of i.startFields) if (!f.hint) warn('cong-khai-thieu-goi-y', `Mục "${f.id}" chưa có gợi ý điền`, { field: f.id })
  }

  if (i.luuTru !== undefined) {
    if (!int(i.luuTru, 1, 3650)) err('luu-tru-doc', 'Số ngày lưu phải từ 1 đến 3650')
    if (KEEPS_OUTSIDE.some(has)) err('luu-tru-khoi', 'Quy trình có hạn lưu chỉ dùng được các bước: bắt đầu, tra dữ liệu, quy tắc, chia trường hợp, điền thêm thông tin, tiện ích, kết thúc')
  }
  return out
}

// The variables a start produces besides its form fields: what the intake derives and what the BFF sets.
export function bienSinhRa(personal: PersonalMap, coGoiSo: boolean): { name: string; type: 'string' | 'long' }[] {
  const out: { name: string; type: 'string' | 'long' }[] = []
  for (const [id, p] of Object.entries(personal)) {
    if (p.mode === 'hash') out.push({ name: `${id}_bam`, type: 'string' })
    if (p.kind === 'cccd') out.push({ name: `${id}_namSinh`, type: 'long' }, { name: `${id}_tuoi`, type: 'long' }, { name: `${id}_gioiTinh`, type: 'string' })
    for (const e of p.extract ?? []) out.push({ name: e.id, type: e.type })
  }
  if (coGoiSo) out.push({ name: 'uuTien', type: 'long' })
  return out
}

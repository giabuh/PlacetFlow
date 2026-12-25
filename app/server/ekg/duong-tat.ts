// SPDX-License-Identifier: Apache-2.0
// The fast path of Hỏi đáp: a common question is read in code into the same raw steps the model would plan, and answered from
// the facts alone, so a small local model, or none, still answers it right. Anything not plainly one of these shapes gives null,
// and the model path stays as it was. Pure.
import { foldName, readsBudget } from './concepts.ts'
import { STATUS_LABEL, buoc, dong, vnd } from './format.ts'
import type {
  DongSoSanh,
  DuongTatCatalog,
  DuongTatFact,
  HieuNhanhResult,
  HoiDapCatalogEntry,
  HoiDapGroupByField,
  HoiDapStatusIn,
  KieuTongHopDonVi,
  PreviousTurn,
  RawPlanStep,
  StepRunLike,
  TongHopSummary,
} from './types.ts'

type NameField = 'don_vi' | 'quy_trinh' | 'loai_chi'
type FoundNames = {
  don_vi?: string
  quy_trinh?: string
  loai_chi?: string
  cacDonVi?: string[]
}
type PeriodSpec = { nam?: number; thoi_gian?: string }
type WordSpan = { w: string; at: number; end: number }
type ReadResult = {
  words: WordSpan[]
  toks: string[]
  used: boolean[]
  names: FoundNames
  periods: PeriodSpec[]
  nameSpans: Partial<Record<NameField, Array<[number, number]>>>
  periodSpans: Array<[number, number]>
  has: (...ps: string[]) => boolean
}
type KeOptions = {
  yearNow?: number
  thangNay?: number | null
  coViecCho?: boolean
  roles?: string[]
}
type KeResult =
  | { buoc: RawPlanStep[]; ghiChu?: string; hoiLai?: never }
  | { hoiLai: 'don_vi' | 'quy_trinh'; buoc?: never }
type DoiSpec = {
  don_vi?: string
  quy_trinh?: string
  loai_chi?: string
  nam?: number
  thoi_gian?: string
}
type TrangLink = { nhan: string; href: string }

// Words such a question may hold besides catalog names, periods and the phrases below; any other word sends it to the model.
const WORDS = new Set(('co bi la gi cac nhung cua phong minh toi gui chi tieu tien tong cho ve nao nhieu nhat it cao voi va hoac hon '
  + 'trong con dung thuong hay khien da duoc phai hien nay mot duyet dang may so ban tat ca khoan thi roi toan vi het can khong tra lon biet').split(' '))
// Shared explicit per-unit grouping markers ("theo phòng", "theo đơn vị", "chia theo từng phòng", ...),
// used by both the fixed fast path (ke) and the model path (kieuTongHopDonVi / hoi-dap.ts).
const CHIA_DON_VI_PHRASES = [
  'chia theo tung phong ban', 'chia theo phong ban', 'chia theo tung phong', 'chia theo cac phong', 'chia theo phong',
  'chia theo tung don vi', 'chia theo cac don vi', 'chia theo don vi',
  'chia theo tung bo phan', 'chia theo cac bo phan', 'chia theo bo phan',
  'theo tung phong ban', 'theo phong ban', 'theo tung phong', 'theo cac phong', 'theo phong',
  'theo tung don vi', 'theo cac don vi', 'theo don vi',
  'theo tung bo phan', 'theo cac bo phan', 'theo bo phan',
  'chi tiet tung phong ban', 'chi tiet theo phong ban', 'chi tiet tung phong', 'chi tiet theo phong',
  'chi tiet tung don vi', 'chi tiet theo don vi', 'chi tiet tung bo phan', 'chi tiet theo bo phan',
  'tung phong the nao', 'tung don vi the nao', 'tung bo phan the nao',
  'cac phong da chi', 'cac phong da tieu', 'cac phong chi', 'cac phong tieu', 'cac don vi da chi', 'cac don vi da tieu',
]
// Every unit at once, asked of the budgets.
const MOI_PHONG = ['cac phong', 'cac don vi', 'cac bo phan', 'moi phong', 'moi don vi', 'tung phong', 'tung don vi', 'tung bo phan', 'cong ty', 'to chuc']
// Money that is left, said without the word "ngân sách".
const CON_LAI = ['con bao nhieu', 'con lai', 'con duoc bao nhieu', 'con duoc chi', 'con duoc tieu', 'con nhieu', 'con tien']
const THEO_PHONG_MINH_RE = / theo (?:phong|don vi|bo phan)(?: cua)? (?:minh|toi) /
// Longest phrase first so "theo don vi" / "theo tung bo phan" is eaten whole before shorter "don vi" / "bo phan".
const PHRASES = ['vi sao', 'tai sao', 'ly do', 'nguyen nhan', 'nha cung cap', 'loai chi', 'quy trinh', 'don vi', 'bo phan', 'ngan sach',
  'han muc', 'dinh muc', 'de nghi', 'ho so', 'tu choi', 'bo sung', 'tra lai', 'bao nhieu', 'so sanh', 'cong ty', 'to chuc', 'pho bien',
  'con lai', 'tong cong', 'sap het', 'gan het', 'sap can', 'gan can', 'sap vuot', 'gan vuot', 'som nhat', 'truoc cuoi nam',
  'the nao', 'ra sao', ...MOI_PHONG, ...CHIA_DON_VI_PHRASES].map((p) => p.split(' ')).sort((a, b) => b.length - a.length)
// Allowed only in a question about the waiting tasks.
const VIEC = new Set(['viec', 'hop', 'nen', 'xem', 'truoc', 'nhanh', 'vuot', 'lam'])
const STATUS: Record<HoiDapStatusIn, string[]> = { 'tu-choi': ['tu choi'], 'bo-sung': ['bo sung'], 'dang-cho': ['dang cho', 'cho duyet'], 'da-duyet': ['da duyet', 'duoc duyet'] }
const GROUP: Record<Exclude<HoiDapGroupByField, 'trang_thai'>, string[]> = { loai_chi: ['loai chi nao'], quy_trinh: ['quy trinh nao'], nha_cung_cap: ['nha cung cap nao'],
  don_vi: ['phong nao', 'don vi nao', 'bo phan nao', 'ban nao'], thang: ['thang nao'], quy: ['quy nao'], nam: ['nam nao'] }
const SPENT = ['da chi', 'chi tieu', 'tieu bao nhieu', 'chi bao nhieu', 'da tieu', 'chi nhieu', 'tieu nhieu', 'duoc tra', 'tra nhieu', 'tra bao nhieu']
const YEAR = /^20\d\d$/

// Marks every free occurrence of seq in toks as used; where each starts.
function eat(toks: string[], used: boolean[], seq: string[]): number[] {
  const at: number[] = []
  for (let i = 0; i + seq.length <= toks.length; i++) {
    if (!seq.every((w, j) => !used[i + j] && toks[i + j] === w)) continue
    seq.forEach((_, j) => { used[i + j] = true })
    at.push(i)
  }
  return at
}

// The unit, process and category the question names (longest name first), or null when one list is named twice.
function namesIn(toks: string[], used: boolean[], cat: DuongTatCatalog, spans: Partial<Record<NameField, Array<[number, number]>>> = {}): FoundNames | null {
  const cands: Array<{ field: NameField; code: string; seq: string[] }> = []
  for (const field of ['don_vi', 'quy_trinh', 'loai_chi'] as const) {
    for (const [code, e] of cat.lists?.[field] ?? []) {
      const seq = foldName(e.name)
      if (!seq.length) continue
      cands.push({ field, code, seq })
      // "Kho vận" names "Phòng Kho vận"; a short rest ("Phòng IT") would catch common words, and "mua hàng" is what a question asks about.
      if (field === 'don_vi' && ['phong', 'ban'].includes(seq[0]) && seq.slice(1).join('').length >= 4 && !seq.slice(1).every((w) => VENDOR_WORDS.has(w))) cands.push({ field, code, seq: seq.slice(1) })
    }
  }
  cands.sort((a, b) => b.seq.length - a.seq.length)
  const found: FoundNames = {}
  const where = new Map<string, number>()
  for (const c of cands) {
    const at = eat(toks, used, c.seq)
    if (!at.length) continue
    if (c.field === 'don_vi') where.set(c.code, Math.min(where.get(c.code) ?? Infinity, ...at))
    if (found[c.field] && found[c.field] !== c.code) {
      // Two units may be compared ("phòng A và phòng B"); ke() takes them only then.
      if (c.field !== 'don_vi') return null
      found.cacDonVi = [...new Set([...(found.cacDonVi ?? [found.don_vi!]), c.code])]
      continue
    }
    found[c.field] = c.code
    ;(spans[c.field] ??= []).push(...at.map((i): [number, number] => [i, c.seq.length]))
  }
  // Compared units in the order the question names them.
  found.cacDonVi?.sort((a, b) => where.get(a)! - where.get(b)!)
  return found
}

// The periods named, as { nam } or { thoi_gian }; null for a period read from today ("tháng này") or years that disagree.
function periodsIn(toks: string[], used: boolean[], yearNow: number, spans: Array<[number, number]> = [], thangNay: number | null = null): PeriodSpec[] | null {
  const yearAt = (j: number): [number | null, number] => (YEAR.test(toks[j] ?? '') ? [Number(toks[j]), 1]
    : toks[j] !== 'nam' ? [null, 0]
      : YEAR.test(toks[j + 1] ?? '') ? [Number(toks[j + 1]), 2]
        : toks[j + 1] === 'nay' ? [yearNow, 2] : ['ngoai', 'truoc'].includes(toks[j + 1]) ? [yearNow - 1, 2] : [null, 0])
  const subs: Array<{ w: 'quy' | 'thang'; n: number; y: number | null }> = []
  const years: number[] = []
  for (let i = 0; i < toks.length; i++) {
    if (used[i]) continue
    const w = toks[i]
    // "Tháng này", "quý trước": from today's month, when the caller knows it.
    if ((w === 'quy' || w === 'thang') && ['nay', 'truoc'].includes(toks[i + 1]) && thangNay) {
      const per = w === 'quy' ? 3 : 1
      const now = Math.ceil(thangNay / per)
      const last = 12 / per
      const back = toks[i + 1] === 'truoc'
      subs.push({ w, n: back ? (now === 1 ? last : now - 1) : now, y: back && now === 1 ? yearNow - 1 : yearNow })
      spans.push([i, 2])
      used[i] = used[i + 1] = true
      i += 1
      continue
    }
    if ((w === 'quy' || w === 'thang') && /^\d{1,2}$/.test(toks[i + 1] ?? '')) {
      const n = Number(toks[i + 1])
      if (n < 1 || n > (w === 'quy' ? 4 : 12)) return null
      const [y, k] = yearAt(i + 2)
      subs.push({ w, n, y })
      spans.push([i, 2 + k])
      for (let j = i; j < i + 2 + k; j++) used[j] = true
      i += 1 + k
      continue
    }
    if (['quy', 'thang', 'nam'].includes(w) && toks[i + 1] === 'nao') { used[i] = true; continue }
    if (w === 'quy' && toks[i + 1] === 'trinh') continue
    const [y, k] = yearAt(i)
    if (k) {
      years.push(y!)
      spans.push([i, k])
      for (let j = i; j < i + k; j++) used[j] = true
      i += k - 1
      continue
    }
    if (['quy', 'thang', 'nam'].includes(w)) return null
  }
  const named = new Set([...subs.map((s) => s.y).filter((y): y is number => y !== null), ...years])
  if (!subs.length) return [...named].map((nam) => ({ nam }))
  if (named.size > 1) return null
  const y0 = [...named][0] ?? yearNow
  const out = subs.map((s) => `${s.y ?? y0}-${s.w === 'quy' ? `Q${s.n}` : String(s.n).padStart(2, '0')}`)
  return [...new Set(out)].map((thoi_gian) => ({ thoi_gian }))
}

const fold = (w: string): string => w.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase()
// The folded words with where each stands in the text, so a follow-up can swap a name or a period in place.
const wordsOf = (text: unknown): WordSpan[] => [...String(text ?? '').matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({ w: fold(m[0]), at: m.index!, end: m.index! + m[0].length }))

// The names and periods of a text, the words they took, and where they stand; null when they cannot be read plainly.
function read(text: unknown, cat: DuongTatCatalog | null | undefined, yearNow: number, thangNay: number | null = null): ReadResult | null {
  const words = wordsOf(text)
  const toks = words.map((x) => x.w)
  if (!toks.length || toks.length > 30 || !cat?.lists) return null
  const used = toks.map(() => false)
  const nameSpans: Partial<Record<NameField, Array<[number, number]>>> = {}
  const periodSpans: Array<[number, number]> = []
  const names = namesIn(toks, used, cat, nameSpans)
  const periods = names && periodsIn(toks, used, yearNow, periodSpans, thangNay)
  if (!periods) return null
  const t = ` ${toks.join(' ')} `
  return { words, toks, used, names, periods, nameSpans, periodSpans, has: (...ps: string[]) => ps.some((p) => t.includes(` ${p} `)) }
}

// The asker's own unit: the one they head, else the one they are a member of; null when none or several.
export function mineOf(cat: DuongTatCatalog, roles: string[] = []): HoiDapCatalogEntry | null {
  const units = [...cat.lists.don_vi.values()]
  const heads = units.filter((e) => e.head && roles.includes(e.head))
  if (heads.length) return heads.length === 1 ? heads[0] : null
  const members = units.filter((e) => e.member)
  return members.length === 1 ? members[0] : null
}

// Answered by rule on every provider (hoi-dap.ts ask).
const VENDOR_WORDS = new Set('mua hang dat o ben thuong xuyen hay lay ma su dung van de nhan ai la'.split(' '))
export const hoiNhaCungCap = (question: unknown): boolean => { const t = spaced(question); return t.includes(' nha cung cap ') && t.includes(' nhat ') && !t.includes(' it nhat ') }

// A question whether a supplier is all right. nhat: the one bought from most; truoc: "nhà cung cấp đó", the one named before; ten: the words that
// name it and no supplier of the list has (list capped at 200, 011_ekg_hoi_dap.sql).
const VAN_DE = / (van de|rui ro|dang ngo|bat thuong|canh bao|dang tin|tin cay|uy tin|co sao khong|on khong|co gi la) /
const NCC_RONG = new Set(('nha cung cap ncc cong ty cty co van de gi khong nao nay do ay kia ve cua cho hoi biet la ai thi va bi duoc xem kiem tra giup minh toi em rui ro dang ngo bat thuong canh bao tin cay uy '
  + 'sao on ma hay hien nhi vay a the ben mua hang voi muon trong').split(' '))
export function hoiVeNcc(question: unknown, cat: DuongTatCatalog): { hits: HoiDapCatalogEntry[]; nhat?: true; truoc?: true; ten?: string } | null {
  const t = spaced(question)
  const ncc = co(t, 'nha cung cap', 'ncc')
  if (HO_SO.some((w) => t.includes(w)) || laChi(t)) return null
  const names = [...(cat.lists.nha_cung_cap?.values() ?? [])].map((e) => ({ e, ten: foldName(e.name).join(' ') })).filter((x) => x.ten)
  const exact = names.filter((x) => t.includes(` ${x.ten} `)).sort((a, b) => b.ten.length - a.ten.length)
  let rest = exact.length ? t.replace(` ${exact[0]!.ten} `, ' ') : t
  rest = rest.trim().split(' ').filter((w) => w && !NCC_RONG.has(w)).join(' ')
  const asks = VAN_DE.test(t)
  // Only the words, as from the quick search: what can be asked of them. Only a name: the same as asking about it.
  if (!asks && !rest && !exact.length && ncc && !co(t, 'nao', 'nhat')) return { hits: [] }
  if (!asks && (!ncc || !exact.length || rest)) return null
  if (exact.length) return { hits: exact.filter((x) => x.ten === exact[0]!.ten).map((x) => x.e) }
  if (asks && ncc && t.includes(' nhat ')) return { hits: [], nhat: true }
  const words = rest.split(' ').filter(Boolean)
  const hits = words.length ? names.filter((x) => words.every((w) => ` ${x.ten} `.includes(` ${w} `))).map((x) => x.e) : []
  if (hits.length) return { hits }
  if (words.length && !ncc) return null
  return words.length ? { hits: [], ten: words.join(' ') } : co(t, 'nao') ? { hits: [] } : { hits: [], truoc: true }
}
const laChi = (t: string): boolean => MUA.some((w) => t.includes(w)) && /\d/.test(t)

// The questions of one message, each as it was written: "Nhà cung cấp nào mua nhiều nhất, và nhà đó có vấn đề gì không?". Pure cutting; whether a
// piece can be answered, or asks anything of its own (hoiRieng), is decided after.
export const tachCau = (question: unknown): string[] => String(question ?? '').split(/[?!;\n]+|[.,]\s+|\s+(?=(?:và|va|đồng thời|với lại)\s)/iu)
  .map((x) => x.replace(/^\s*(?:(?:và|va|đồng thời|với lại|còn(?!\s+(?:bao|lại|được|nhiều|tiền|mấy))|rồi|thì)\s+)+/iu, '').trim()).filter((x) => x.includes(' '))
const KHONG_RIENG = new Set(('thi vao dau o cho nao gio lam sao the phai can gi bay di roi vay a nhi duoc khong co toi minh em ban anh chi ai hoi nua nhe nen xem la nhu de biet cho giup voi va muon con den bao may ra tai vi').split(' '))
export const hoiRieng = (cau: string): boolean => co(spaced(cau), ...CON_LAI) || / (gi|nao|sao|dau|khong|bao nhieu|bao gio|may|ai|chua) /.test(spaced(cau)) && spaced(cau).trim().split(' ').filter((w) => !KHONG_RIENG.has(w)).length >= 2

// The budgets of all units at once, or what they spent and have left. Answered by rule on every provider (hoi-dap.ts ask): the budgets the
// asker may read, one line each, instead of asking back which unit.
const CAC_DON_VI = ['cac phong', 'cac don vi', 'cac bo phan', 'moi phong', 'moi don vi', 'moi bo phan', 'tung phong', 'tung don vi', 'tung bo phan']
export const hoiNganSachCacDonVi = (question: unknown): boolean => {
  const t = spaced(question)
  return (coChiaTheoDonVi(question) || co(t, ...CAC_DON_VI)) && !co(t, 'nao', 'nhat', 'het', 'can', 'vuot', 'minh', 'toi', 'vi sao', 'tai sao', 'so sanh', 'de nghi', 'ho so', 'viec')
    && (co(t, 'ngan sach', 'han muc', 'dinh muc') || (co(t, ...SPENT) && co(t, 'con bao nhieu', 'con lai')))
}

// question → { buoc: raw plan steps (validated later by stepOf, like the model's) } | { hoiLai: the list to ask back } | null.
// roles: the asker's; "phòng mình" is the one unit whose head role they hold.
function ke(question: string, cat: DuongTatCatalog, { yearNow, thangNay = null, coViecCho = false, roles }: KeOptions = {}): KeResult | null {
  const r = read(question, cat, yearNow!, thangNay)
  if (!r) return null
  const { toks, used, periods, has } = r
  const { cacDonVi, ...names } = r.names
  for (const p of PHRASES) eat(toks, used, p)
  const vendorTop = hoiNhaCungCap(question)
  const rest = toks.filter((w, i) => !used[i] && !WORDS.has(w) && !(vendorTop && VENDOR_WORDS.has(w)))

  if (has('hop viec', 'viec can lam') || (has('viec') && has('nen duyet', 'nen xem', 'duyet truoc', 'xem truoc', 'vuot', 'duyet nhanh', 'dang cho', 'cho duyet'))) {
    // What is asked of the inbox: the ones over budget, the ones quick to approve, or (by default) the order to take them in.
    const loc = has('vuot') ? 'vuot' as const : has('duyet nhanh') ? 'nhanh' as const : null
    return coViecCho && rest.every((w) => VIEC.has(w)) ? { buoc: [{ cong_cu: 'viec_cho', ...(loc && { loc }) }] } : null
  }
  if (rest.length) return null

  const statuses = (Object.keys(STATUS) as HoiDapStatusIn[]).filter((k) => has(...STATUS[k]))
  const groups = (Object.keys(GROUP) as Array<keyof typeof GROUP>).filter((k) => has(...GROUP[k]))
  const group = groups.length > 1 ? null : groups.length ? groups[0] : has('nao', 'nhat') ? null : undefined
  // "Phòng mình" is the unit the asker heads, else the one they belong to, when it is one and no other unit is named.
  const mineUnit = mineOf(cat, roles)
  const own = has('minh', 'toi') && !names.don_vi && mineUnit ? mineUnit.filter : null
  const mine = has('minh', 'toi') && !own
  // Otherwise it is the asker's unit only when they see one; never with another unit named.
  const unitOk = !mine || (!names.don_vi && cat.lists.don_vi.size === 1)
  const filters = { ...names, ...(own && { don_vi: own }) }
  const budget = has('ngan sach', 'han muc', 'dinh muc')
  // "Chi cho quảng cáo năm nay bao nhiêu" or "chi đã duyệt": approved spending queries.
  const spent = has(...SPENT)
    || ((has('tong tien') || has('chi')) && has('da duyet') && !has('bao nhieu de nghi', 'bao nhieu ho so', 'may de nghi', 'so de nghi'))
    || (has('chi') && has('bao nhieu') && !has('bao nhieu de nghi', 'bao nhieu ho so'))
  // "Mua của nhà cung cấp nào nhiều nhất?": the completed requests the asker may read, by supplier.
  if (vendorTop) {
    // "Mình mua" alone is whatever the asker may read; only "phòng mình" narrows it to their unit.
    const phongMinh = has('phong minh', 'phong toi', 'don vi minh', 'bo phan minh')
    if (cacDonVi || (phongMinh && !unitOk) || budget || periods.length > 1 || statuses.some((s) => s !== 'da-duyet')) return null
    return { buoc: [{ cong_cu: 'tong_hop', nhom_theo: 'nha_cung_cap', trang_thai: 'da-duyet', ...(phongMinh ? filters : names), ...periods[0] }] }
  }
  // "Đề nghị nào lớn nhất năm nay": the largest by amount, in any status unless one is named.
  if (has('de nghi nao', 'ho so nao', 'khoan nao', 'khoan chi nao') && has('lon nhat', 'cao nhat', 'nhieu tien nhat')) {
    if (cacDonVi || mine || statuses.length > 1 || periods.length > 1 || groups.length) return null
    return { buoc: [{ cong_cu: 'tim_ho_so', sap_xep: 'so_tien', ...filters, ...(statuses[0] && { trang_thai: statuses[0] }), ...periods[0] }] }
  }
  // What is left, alone or beside what is spent. The budget line holds both; what it does not hold (one month, one kind of spending, a budget
  // the asker may not read) is read beside it or named, never passed over.
  const conLai = has(...CON_LAI)
  const tatCa = !names.don_vi && !cacDonVi && !has('phong minh', 'don vi minh', 'bo phan minh') && (has(...MOI_PHONG) || coChiaTheoDonVi(question))
  const ky = periods[0]
  const sapHet = has('sap het', 'gan het', 'sap can', 'gan can', 'sap vuot', 'gan vuot') || (has('het', 'can') && has('som nhat', 'truoc cuoi nam'))
  if ((budget || conLai || (spent && tatCa && has('cac phong', 'cac don vi', 'moi phong', 'moi don vi') && !has('theo cac phong', 'theo cac don vi', 'so sanh', 'giua cac phong', 'giua cac don vi', 'tong') && roles && readsBudget(roles) && !ky?.thoi_gian && !names.loai_chi && !names.quy_trinh))
    && !sapHet && !has('de nghi', 'ho so', 'viec', 'tra lai', 'vi sao', 'tai sao', 'ly do', 'nguyen nhan')) {
    if (!(conLai || spent || tatCa || has('con', 'bao nhieu', 'da dung')) || group !== undefined || periods.length > 1 || statuses.some((s) => s === 'tu-choi' || s === 'bo-sung')) return null
    const named = cacDonVi ?? (names.don_vi ? [names.don_vi] : null)
    // An asker not known: ask back which unit. Somebody known without a unit of their own gets every budget they may read.
    if (!named && !tatCa && !roles && (mine || cat.lists.don_vi.size > 1)) return cat.lists.don_vi.size > 1 ? { hoiLai: 'don_vi' } : null
    const units = named ?? (tatCa ? null : own ? [own] : roles && !readsBudget(roles) && mineUnit ? [mineUnit.filter] : null)
    const headOf = (code: string) => cat.lists.don_vi.get(code)?.head
    const xem = !roles || (units ? units.every((u) => readsBudget(roles, [headOf(u)])) : readsBudget(roles, [...cat.lists.don_vi.values()].map((e) => e.head)))
    const hep = { ...(names.quy_trinh && { quy_trinh: names.quy_trinh }), ...(names.loai_chi && { loai_chi: names.loai_chi }) }
    const rieng = Object.keys(hep).length > 0
    const nam = ky?.nam ?? (ky?.thoi_gian ? Number(ky.thoi_gian.slice(0, 4)) : tatCa ? yearNow : undefined)
    const chi = spent && (rieng || Boolean(ky?.thoi_gian) || !xem) && (!units || units.length <= 3)
    const ghiChu = [
      rieng && xem && `Ngân sách tính chung cho cả phòng, không chia riêng cho ${(['loai_chi', 'quy_trinh'] as const).flatMap((f) => cat.lists[f]?.get(names[f]!)?.name ?? []).join(', ')}.`,
      ky?.thoi_gian && xem && (spent && !chi ? `Đây là số của cả năm ${nam}. Trợ lý chưa tính riêng được ${periodText(ky)} cho từng phòng.` : 'Ngân sách tính theo cả năm.'),
      tatCa && xem && roles && !readsBudget(roles) && `Bạn chỉ xem được ngân sách của phòng mình. Các phòng khác, hãy hỏi ${hoiAi('tien', nguoiOf(cat, roles))}.`,
    ].filter(Boolean).join(' ')
    const theo = units ?? [undefined]
    return { buoc: [
      ...(chi ? theo.map((u): RawPlanStep => ({ cong_cu: 'tong_hop', trang_thai: 'da-duyet', ...hep, ...(u && { don_vi: u }), ...(tatCa && { nhom_theo: 'don_vi' as const }), ...ky })) : []),
      ...theo.map((u): RawPlanStep => ({ cong_cu: 'ngan_sach', ...(u && { don_vi: u }), ...(nam && { nam }) })),
    ], ...(ghiChu && { ghiChu }) }
  }
  if (coChiaTheoDonVi(question)) {
    if (cacDonVi || names.don_vi || mine || budget || has('viec', 'tra lai') || statuses.length > 1 || periods.length > 1 || groups.length) return null
    if (!spent && !has('tong', 'tong cong', 'bao nhieu')) return null
    const trangThai = statuses[0] ?? (spent ? 'da-duyet' as const : undefined)
    return { buoc: [{ cong_cu: 'tong_hop', nhom_theo: 'don_vi', ...filters, ...(trangThai && { trang_thai: trangThai }), ...periods[0] }] }
  }
  if (cacDonVi) {
    // Two or three units compared: their approved spending side by side, one step each, in one period at most.
    if (!spent || !has('so sanh', 'va', 'voi') || cacDonVi.length > 3 || periods.length > 1 || mine || statuses.some((s) => s !== 'da-duyet') || groups.length) return null
    return { buoc: cacDonVi.map((don_vi) => ({ cong_cu: 'tong_hop' as const, trang_thai: 'da-duyet' as const, ...names, don_vi, ...periods[0] })) }
  }

  if (has('vi sao', 'tai sao', 'ly do', 'nguyen nhan')) {
    if (!has('tra lai', 'tu choi', 'bo sung') || groups.length || !unitOk || periods.length > 1 || budget || spent) return null
    const st = statuses.filter((s) => s === 'tu-choi' || s === 'bo-sung')
    const trangThai = st.length === 1 && !has('tra lai') ? st[0] : undefined
    // "Vì sao hay bị trả lại?" names nothing: ask back which process, when there is a choice.
    if (!trangThai && !Object.keys(names).length && !mine) return (cat.lists.quy_trinh?.size as number) > 1 ? { hoiLai: 'quy_trinh' } : null
    return { buoc: [{ cong_cu: 'ly_do', ...filters, ...(trangThai && { trang_thai: trangThai }), ...periods[0] }] }
  }
  if (budget && !spent && !has('de nghi', 'ho so')) {
    if (sapHet) {
      if (mine || group !== 'don_vi' || statuses.length || Object.keys(filters).length) return null
      if (periods.length > 1 || periods[0]?.thoi_gian || (periods[0]?.nam && periods[0].nam !== yearNow)) return null
      return { buoc: [{ cong_cu: 'ngan_sach', sap_het: true, nam: periods[0]?.nam ?? yearNow }] }
    }
  }
  if (budget || has('viec', 'tra lai')) return null
  const twoOk = periods.length < 2 || (periods.length === 2 && has('so sanh', 'voi', 'va'))
  if (spent) {
    if (statuses.some((s) => s !== 'da-duyet') || group === null || !twoOk || (periods.length === 2 && group)) return null
    if (!unitOk) return mine && !names.don_vi && cat.lists.don_vi.size > 1 ? { hoiLai: 'don_vi' } : null
    const base: RawPlanStep = { cong_cu: 'tong_hop', trang_thai: 'da-duyet', ...filters, ...(group && { nhom_theo: group }) }
    return { buoc: periods.length ? periods.map((p) => ({ ...base, ...p })) : [base] }
  }
  if (has('bao nhieu de nghi', 'bao nhieu ho so', 'may de nghi', 'so de nghi')) {
    if (statuses.length > 1 || group !== undefined || !unitOk || !twoOk) return null
    const base: RawPlanStep = { cong_cu: 'tong_hop', ...filters, ...(statuses[0] && { trang_thai: statuses[0] }) }
    return { buoc: periods.length ? periods.map((p) => ({ ...base, ...p })) : [base] }
  }
  return null
}

// question → raw plan steps, or null.
export const ketHoach = (question: string, cat: DuongTatCatalog, opts?: KeOptions): RawPlanStep[] | null => ke(question, cat, opts)?.buoc ?? null

const WORD = { don_vi: 'đơn vị', quy_trinh: 'quy trình', loai_chi: 'loại chi', nam: 'năm' } as const
const ASK = { don_vi: 'Bạn hỏi đơn vị nào?', quy_trinh: 'Bạn hỏi quy trình nào?' } as const
// What may stand around the names in a follow-up such as "Thế còn năm 2026?" or "Phòng Kinh doanh thì sao?".
const FILLER = new Set('con the thi sao vay nhi a oi nhe va cua phong don vi quy trinh ben'.split(' '))
const periodText = (p: PeriodSpec): string => (p.nam ? `năm ${p.nam}` : p.thoi_gian!.includes('Q') ? `quý ${p.thoi_gian!.slice(6)} năm ${p.thoi_gian!.slice(0, 4)}`
  : `tháng ${Number(p.thoi_gian!.slice(5))} năm ${p.thoi_gian!.slice(0, 4)}`)

// The names and the one period of a message that holds nothing else, as plan fields; null otherwise.
function onlyNames(question: string, cat: DuongTatCatalog, yearNow: number): DoiSpec | null {
  const r = read(question, cat, yearNow)
  if (!r || r.names.cacDonVi || r.periods.length > 1 || r.toks.some((w, i) => !r.used[i] && !FILLER.has(w))) return null
  const doi: DoiSpec = { ...r.names, ...r.periods[0] }
  return Object.keys(doi).length ? doi : null
}

// The previous question's plan with the new names and period in place, and that question rewritten with them.
function followUp(truoc: { cau: string }, doi: DoiSpec, cat: DuongTatCatalog, opts: KeOptions): { buoc: RawPlanStep[]; hieuLa: string } | null {
  const r = read(truoc.cau, cat, opts.yearNow!)
  const base = ketHoach(truoc.cau, cat, opts)
  if (!r || !base || base.some((s) => s.cong_cu === 'viec_cho' || s.sap_het)) return null
  const ky = Boolean(doi.nam || doi.thoi_gian)
  // Two periods compared, or a budget asked by quarter, or by process: not one plain swap.
  if (ky && base.length > 1) return null
  if (base[0].cong_cu === 'ngan_sach' && (doi.thoi_gian || doi.quy_trinh || doi.loai_chi)) return null
  const buoc: RawPlanStep[] = base.map(({ nam, thoi_gian, ...s }) => ({ ...s, ...(ky ? {} : { ...(nam && { nam }), ...(thoi_gian && { thoi_gian }) }), ...doi }))
  const swaps: Array<{ span: Array<[number, number]> | undefined; text: string; keepCase?: boolean }> = []
  const what: string[] = []
  for (const f of ['don_vi', 'quy_trinh', 'loai_chi'] as const) {
    if (!doi[f]) continue
    const name = cat.lists[f]!.get(doi[f]!)!.name
    swaps.push({ span: r.nameSpans[f], text: name, keepCase: true })
    what.push(`${WORD[f]}: ${name}`)
  }
  if (ky) {
    swaps.push({ span: r.periodSpans, text: periodText(doi) })
    what.push(doi.nam ? `năm: ${doi.nam}` : `thời gian: ${periodText(doi)}`)
  }
  // Each old name or period said once is replaced where it stands; else the new ones are said after the question.
  if (!swaps.every((s) => s.span?.length === 1)) return { buoc, hieuLa: `${truoc.cau} (${what.join(', ')})` }
  let cau = truoc.cau
  for (const { span: [[i, len]], text, keepCase } of (swaps as Array<{ span: [[number, number]]; text: string; keepCase?: boolean }>).sort((a, b) => b.span[0][0] - a.span[0][0])) {
    const from = r.words[i].at
    const to = r.words[i + len - 1].end
    const up = !keepCase && /\p{Lu}/u.test(cau[from])
    cau = cau.slice(0, from) + (up ? text.charAt(0).toUpperCase() + text.slice(1) : text) + cau.slice(to)
  }
  return { buoc, hieuLa: cau }
}

// The fast reading of a message, the previous turn considered: { buoc, hieuLa? } | { hoiLai: { cau, can } } | null (the model reads it).
export function hieuNhanh(question: string, cat: DuongTatCatalog, { yearNow, thangNay = null, coViecCho = false, truoc = null, roles }: KeOptions & { truoc?: PreviousTurn | null } = {}): HieuNhanhResult | null {
  const opts = { yearNow, thangNay, coViecCho, roles }
  const own = ke(question, cat, opts)
  // "Còn bao nhiêu?" after a question about one unit is about that unit.
  const cu = own && / con /.test(spaced(question)) && !co(spaced(question), 'minh', 'toi', ...MOI_PHONG) && typeof truoc?.cau === 'string' && !read(question, cat, yearNow!)?.names.don_vi
    ? read(truoc.cau, cat, yearNow!)?.names.don_vi : undefined
  if (cu && (own!.hoiLai || own!.buoc!.every((s) => s.cong_cu === 'ngan_sach' && !s.sap_het))) {
    const cau = `${question} (${WORD.don_vi}: ${cat.lists.don_vi.get(cu)!.name})`
    const lai = ke(cau, cat, opts)
    if (lai?.buoc) return { ...lai, hieuLa: cau }
  }
  if (own?.buoc) return own
  if (typeof truoc?.cau === 'string' && truoc.cau.trim()) {
    const doi = onlyNames(question, cat, yearNow!)
    const can = truoc.hoiLai?.can
    // The answer to the question asked back, said the way a tapped choice says it.
    if (doi?.[can as keyof DoiSpec] && Object.keys(doi).length === 1) {
      const value = can === 'nam' ? doi.nam : cat.lists[can as 'don_vi' | 'quy_trinh']!.get(doi[can as 'don_vi' | 'quy_trinh']!)!.name
      const cau = `${truoc.cau} (${WORD[can as keyof typeof WORD]}: ${value})`
      const buoc = ketHoach(cau, cat, opts)
      if (buoc) return { buoc, hieuLa: cau }
    }
    const next = doi && followUp(truoc as { cau: string }, doi, cat, opts)
    if (next) return next
  }
  // One question asked back per chain.
  return own?.hoiLai && !truoc?.hoiLai ? { hoiLai: { cau: ASK[own.hoiLai], can: own.hoiLai } } : null
}

// Topics the spending data never holds; a word that could name a request (a person, an item) is not here.
const NGOAI = ['doanh thu', 'loi nhuan', 'gia vang', 'thoi tiet', 'chung khoan', 'gia co phieu']
export function ngoaiDuLieu(question: unknown): boolean {
  const t = ` ${wordsOf(question).map((x) => x.w).join(' ')} `
  return NGOAI.some((p) => t.includes(` ${p} `)) || / ty gia (?!tri )/.test(t)
}

// Somebody who looks for something, or asks how or where: never a draft of a new request, whatever is named in it.
export const laCauHoi = (question: unknown): boolean => / (tim|o dau|vao dau|lam sao|lam the nao|nhu the nao|cua toi|toi da gui) /.test(spaced(question))

// A date that should remind somebody (an inspection, a warranty): a register does it. Not the reminding of an approver.
// How many of a thing are left in stock: a register holds that, never the spending data.
const KHONG_PHAI_MON = 'tien|dong|trieu|ngan|kinh|han|de|don|ho|phieu|yeu|to|viec|ngay|tuan|thang|nam|gio|phut|nguoi|phong|don|buoc|phan|nua|chua|cho|la|thi|duoc|vay|the|nhi|a|roi|va|o|trong|so'
const TON_KHO = new RegExp(` (ton kho|trong kho|con hang) | con (bao nhieu|may) (?!(${KHONG_PHAI_MON}) )[a-z]`)
export const hoiTonKho = (question: unknown): boolean => {
  const t = spaced(question)
  return TON_KHO.test(t) && !co(t, 'ngan sach', 'tien', 'kinh phi', 'han muc', 'dinh muc', 'chi tieu', 'mua', 'de nghi', 'ho so')
}
export const hoiNhacNgay = (question: unknown): boolean => {
  const t = spaced(question)
  return !/ (duyet|ho so|de nghi|don|nguoi|truong) /.test(t) && (/ (nhac|bao truoc|canh bao) (.* )?(ngay|den han|han|kiem tra|bao tri|bao hanh|bao duong|het han|dinh ky|lich) /.test(t)
    || / (lich|den han|han|den ngay) (kiem tra|bao tri|bao hanh|bao duong) /.test(t) || / so du lieu /.test(t) || / (theo doi|quan ly) (ton kho|thiet bi|tai san|bao hanh) /.test(t))
}

// "Tìm lại đề nghị mua máy ảnh của tôi": the words that name the request, or [] when it only asks where they stand; null for anything else.
const TIM = /^(tim|lai|o|dau|den|roi|dang|buoc|nao|sao|lam|the|cach|de|xem|duyet|chua|cua|toi|minh|da|gui|cho|biet|muon|can|nghi|ho|so|don|phieu|yeu|cau|theo|doi|trang|thai|ai|giu|cai|nay|hom|truoc|giup|voi|thay|khong|duoc|kiem|tra|nhu|thi|a|ma|la)$/
export function timCuaToi(question: unknown): string[] | null {
  const t = spaced(question)
  if (!HO_SO.some((w) => t.includes(w)) || !co(t, 'cua toi', 'cua minh', 'toi da gui', 'tim lai')) return null
  if (!co(t, 'tim', 'o dau', 'den dau', 'buoc nao', 'sao roi', 'the nao roi', 'duyet chua', 'xem lai', 'ai giu', 'ai dang giu', 'xem') || co(t, 'tu choi', 'bo sung', 'tra lai', 'huy', 'rut', 'thu hoi', 'dinh kem', 'sua', 'vi sao', 'bao nhieu', 'cua phong')) return null
  return t.trim().split(' ').filter((w) => !TIM.test(w))
}

// "How do I…" about the app itself: the steps and the pages to open, never the data. Null for anything else.
// shortcut: the default words (đề nghị, quy trình); an org that renamed them still reads these, pass its terms if one asks.
const CACH = [' lam sao ', ' lam the nao ', ' the nao de ', ' cach ', ' huong dan ', ' o dau ', ' vao dau ', ' cho nao ', ' tao sao ', ' gui sao ', ' nhu the nao ']
const MUA = [' mua ', ' thue ', ' tam ung ', ' thanh toan ']
const HO_SO = [' don ', ' de nghi ', ' ho so ', ' phieu ', ' yeu cau ', ' to trinh ']
const TRANG = {
  catalog: { nhan: 'Tạo đề nghị', href: '#/quy-trinh' }, mine: { nhan: 'Đề nghị của tôi', href: '#/de-nghi' }, tasks: { nhan: 'Việc cần làm', href: '#/viec' },
  refused: { nhan: 'Đề nghị của tôi › Từ chối', href: '#/de-nghi?loc=tu-choi' }, approved: { nhan: 'Đề nghị của tôi › Đã duyệt', href: '#/de-nghi?loc=da-duyet' },
}
// A request that is sent already: how to correct it, and where the finished ones stand. Read before the guide for a new one, which "gửi" would catch.
// "Đề nghị sửa máy lạnh" is a request for a repair: the word has to stand before the request, or the sentence says it was sent.
const SUA_DON = / (sua|chinh sua|thay doi|cap nhat)( (?!chua )[a-z0-9]+){0,3} (de nghi|don|phieu|ho so|yeu cau|to trinh) /
const DA_GUI = / (da gui|gui roi|vua gui|lo gui) /
const GUI_SAI = / (gui|nhap|ghi|dien|viet) (nham|sai|lon) /
const SO_LIEU_DON = ['bao nhieu', 'vi sao', 'tai sao', 'ly do', 'hay bi', 'quy trinh', 'bieu mau', 'phong', 'nam nay', 'nam ngoai', 'nam truoc', 'thang', 'quy']
const daGui = (cau: string): (keyof typeof DA_XONG) | null => {
  const t = cau.replaceAll(' don vi ', ' ')
  if (!HO_SO.some((w) => t.includes(w)) && !DA_GUI.test(t) && !GUI_SAI.test(t)) return null
  if (co(t, ...SO_LIEU_DON, 'bo sung', 'tra lai', 'huy', 'rut', 'thu hoi')) return null
  const sua = SUA_DON.test(t) || GUI_SAI.test(t) || (DA_GUI.test(t) && co(t, 'sua', 'thay doi', 'cap nhat', 'doi so tien', 'doi noi dung'))
  if (co(t, 'bi tu choi', 'tu choi roi', 'da tu choi')) return sua || co(t, 'gui lai', 'lam lai', 'lam gi', 'lam sao', 'the nao', 'tinh sao', 'gio sao') ? 'suaTuChoi' : hoiCho(t) ? 'tuChoi' : null
  return sua ? 'suaDaGui' : co(t, 'da duyet', 'duoc duyet', 'da duoc duyet') && hoiCho(t) ? 'daDuyet' : null
}
const hoiCho = (t: string): boolean => co(t, 'o dau', 'vao dau', 'cho nao', 'tim', 'xem', 'xem lai', 'coi', 'muc nao', 'trang nao')
const DA_XONG = {
  tuChoi: { trang: ['refused'], text: `Để xem lại các đề nghị của bạn bị từ chối:${buoc(['Mở Đề nghị của tôi', 'Bấm Từ chối ở hàng nút phía trên danh sách; mỗi đề nghị có ghi lý do', 'Muốn gửi lại: mở đề nghị đó rồi bấm Sửa và gửi lại, nội dung cũ được điền sẵn'])}` },
  daDuyet: { trang: ['approved'], text: `Để xem các đề nghị của bạn đã được duyệt:${buoc(['Mở Đề nghị của tôi', 'Bấm Đã duyệt ở hàng nút phía trên danh sách', 'Mở một đề nghị để xem ai đã duyệt và tải văn bản, nếu có'])}` },
  suaTuChoi: { trang: ['refused'], text: `Đề nghị bị từ chối thì sửa rồi gửi lại:${buoc(['Mở Đề nghị của tôi, bấm Từ chối ở hàng nút phía trên danh sách', 'Mở đề nghị đó và đọc lý do', 'Bấm Sửa và gửi lại, nội dung cũ được điền sẵn', 'Sửa chỗ cần sửa rồi gửi'])}` },
  suaDaGui: { trang: ['mine'], text: `Đề nghị đã gửi không sửa ngay trên trang được. Bạn rút lại rồi gửi bản đúng:${buoc(['Mở Đề nghị của tôi, bấm vào đề nghị cần sửa', 'Bấm Rút lại đề nghị. Nút này có khi chưa ai xử lý đề nghị', 'Bấm Tạo đề nghị mới, nội dung cũ được điền sẵn', 'Sửa chỗ sai rồi gửi'])}\n\nĐã có người xử lý thì nhờ người đang giữ trả lại để bạn bổ sung; trang của đề nghị ghi ai đang giữ. Đã bị từ chối thì bấm Sửa và gửi lại.` },
} satisfies Record<string, { trang: Array<keyof typeof TRANG>; text: string }>
const HUONG_DAN: Array<{ khi: (t: string) => boolean; trang: Array<keyof typeof TRANG>; text: string }> = [
  { khi: (t) => [' bo sung ', ' tra lai '].some((w) => t.includes(w)), trang: ['tasks', 'mine'],
    text: `Khi đề nghị bị trả lại để bổ sung:${buoc(['Mở Việc cần làm hoặc Đề nghị của tôi, chọn đề nghị ghi “Cần bạn bổ sung”', 'Sửa đúng mục người duyệt yêu cầu, rồi bấm Gửi bổ sung', 'Theo dõi lại ở Đề nghị của tôi'])}` },
  { khi: (t) => t.includes(' duyet '), trang: ['tasks'],
    text: `Để duyệt:${buoc(['Mở Việc cần làm, chọn hồ sơ đang chờ', 'Đọc phần Cần xem trước khi quyết định (ngân sách, giá, hồ sơ tương tự)', 'Bấm Duyệt, Yêu cầu bổ sung hoặc Từ chối; hai việc sau cần ghi lý do'])}` },
  { khi: (t) => [' xem ', ' theo doi ', ' kiem tra ', ' buoc nao ', ' trang thai ', ' den dau ', ' da gui '].some((w) => t.includes(w)), trang: ['mine'],
    text: `Để xem đề nghị đang ở bước nào:${buoc(['Mở Đề nghị của tôi', 'Bấm vào đề nghị: trang đó cho thấy bước đang chờ, người đang giữ và lịch sử duyệt'])}` },
  { khi: (t) => [' tao ', ' gui ', ' lap ', ' nop ', ' viet ', ' tao sao ', ...MUA].some((w) => t.includes(w)), trang: ['catalog', 'mine'],
    text: `Để tạo đề nghị:${buoc(['Bấm Tạo đề nghị, chọn quy trình đúng việc (ví dụ mua sắm, tạm ứng)', 'Điền các mục, đính kèm tệp nếu cần, rồi bấm Gửi đề nghị', 'Theo dõi ở Đề nghị của tôi'])}\nCó thể nhắn ngay cho trợ lý việc cần chi, ví dụ “Tôi muốn mua 2 màn hình 8 triệu”, trợ lý kiểm tra ngân sách và soạn sẵn đề nghị.` },
]
// The rest of the app: each guide names the role its page needs (layout/nav.ts shown()), so one without it is told who
// does it instead of getting a link it cannot open. Checked before the request guides; a request word skips the
// process guide ("tạo đề nghị theo quy trình mua sắm" is a request).
const CACH_RONG = [...CACH, ' the nao ', ' ra sao ', ' duoc khong ', ' bang cach nao ', ' o muc nao ']
const co = (t: string, ...ws: string[]): boolean => ws.some((w) => t.includes(` ${w} `))
const QT = 'quan-tri-quy-trinh'
const HT = 'quan-tri-he-thong'
const BGD = 'ban-giam-doc'
const TRANG_KHAC = {
  admin: { nhan: 'Quản lý quy trình', href: '#/quan-ly' }, users: { nhan: 'Người và đơn vị', href: '#/nguoi-dung' },
  docs: { nhan: 'Văn bản đã cấp', href: '#/van-ban' }, lienThong: { nhan: 'Dữ liệu của phòng', href: '#/lien-thong' },
  settings: { nhan: 'Tên tổ chức', href: '#/cai-dat' }, banSao: { nhan: 'Dữ liệu tổ chức', href: '#/ban-sao' }, quyChe: { nhan: 'Quy chế', href: '#/quy-che' },
  apps: { nhan: 'Trang chính', href: '#/' }, registers: { nhan: 'Sổ dữ liệu', href: '#/so-du-lieu' }, ...TRANG,
}
// What else decides an answer: whether the asker heads a unit, the name of theirs, the unit that keeps the books, and their roles.
export type NguoiHoi = { truong?: boolean; donVi?: string; keToan?: string; vaiTro?: string[] }
export function nguoiOf(cat: DuongTatCatalog, roles: string[] = []): NguoiHoi {
  const units = [...cat.lists.don_vi.values()]
  return { truong: units.some((e) => e.head && roles.includes(e.head)), donVi: mineOf(cat, roles)?.name, vaiTro: roles,
    keToan: units.find((e) => / (ke toan|tai chinh) /.test(` ${foldName(e.name).join(' ')} `))?.name }
}
// What a question is about, for whom to ask. "Số tài khoản" is a supplier's, not an account to sign in with.
type LoaiHoi = 'tien' | 'du-lieu' | 'quy-trinh' | 'khac'
export function loaiHoi(question: unknown): LoaiHoi {
  const t = spaced(question).replace(/ so tai khoan /g, ' ')
  if (co(t, 'ket noi', 'noi duoc', 'noi voi', 'tich hop', 'claude', 'chatgpt', 'chat gpt', 'tai khoan', 'mat khau', 'dang nhap', 'quyen', 'phan quyen', 'vai tro', 'nguoi dung', 'du lieu', 'may chu', 'phan mem', 'he thong', 'excel', 'csv', 'email', 'thong bao')) return 'du-lieu'
  if (co(t, 'ngan sach', 'kinh phi', 'han muc', 'dinh muc', 'tien', 'chi phi', 'chi tieu', 'khoan chi', 'thanh toan', 'tam ung', 'hoan ung', 'hoa don', 'cong no', ...SPENT)) return 'tien'
  return co(t, 'quy trinh', 'bieu mau', 'mau don', 'luong duyet', 'quy tac', 'loai de nghi') ? 'quy-trinh' : 'khac'
}
// The head of the asker's unit, by one word everywhere.
const truongCua = ({ donVi }: NguoiHoi): string => `trưởng ${donVi ?? 'phòng của bạn'}`
// Whom to ask, by what is asked and never the one who asks: the first of the line who is somebody else.
export function hoiAi(loai: LoaiHoi, nguoi: NguoiHoi): string {
  const { truong, donVi, keToan, vaiTro = [] } = nguoi
  const la = (...r: string[]): boolean => r.some((x) => vaiTro.includes(x))
  const trongKeToan = donVi !== undefined && donVi === keToan
  const line: Record<LoaiHoi, Array<[boolean, string]>> = {
    tien: [[trongKeToan && !truong, truongCua(nguoi)], [!trongKeToan && !la('ke-toan', 'tai-chinh'), keToan ?? 'bộ phận Kế toán'], [!la(BGD), 'Ban Giám đốc']],
    'du-lieu': [],
    'quy-trinh': [[!la(QT), 'Quản trị quy trình'], [!la(BGD), 'Ban Giám đốc']],
    khac: [[!truong && !la(BGD), truongCua(nguoi)], [!la(QT), 'Quản trị quy trình']],
  }
  return [...line[loai], [!la(HT), 'Quản trị hệ thống'] as const, [true, 'người cài đặt máy chủ PlacetFlow'] as const].find(([khac]) => khac)![1]
}
// A budget the asker may not read. The words are the same whether there is one or not: that itself is not theirs to know.
export function khongXemNganSach(cat: DuongTatCatalog, roles: string[], code?: string): string | null {
  const units = code ? [cat.lists.don_vi.get(code)] : [...cat.lists.don_vi.values()]
  if (readsBudget(roles, units.map((e) => e?.head))) return null
  const nguoi = nguoiOf(cat, roles)
  const ten = code && units[0]?.name
  const ai = [...new Set([...(ten ? [`trưởng ${ten}`] : []), ...(ten && ten === nguoi.keToan ? [] : [hoiAi('tien', nguoi)])])]
  return `Tài khoản của bạn không xem được ngân sách của ${ten || 'các phòng'}. Cần biết thì hãy hỏi ${ai.join(' hoặc ')}.`
}
const HUONG_DAN_KHAC: Array<{ khi: (t: string) => boolean; quyen?: string[]; ai?: string; trang: Array<keyof typeof TRANG_KHAC>; text: string | ((roles: string[]) => string) }> = [
  { khi: (t) => co(t, 'quy trinh', 'luong duyet') && co(t, 'them', 'tao', 'moi', 'khung ve', 'ban ve', 'sua', 'thiet ke', 'doi', 'trien khai', 'dua vao su dung') && !HO_SO.some((w) => t.includes(w)),
    quyen: [QT], ai: 'Quản trị quy trình', trang: ['admin'],
    text: `Để thêm hoặc sửa quy trình:${buoc(['Mở Quản lý quy trình', 'Bấm Tạo quy trình rồi chọn mẫu, hoặc bấm tên một quy trình có sẵn để sửa', 'Ở mục Các bước, bấm Thêm bước để thêm, bấm Sửa để đổi; chỗ còn thiếu được hỏi ngay trên bước đó', 'Hết lỗi thì bấm Đưa vào sử dụng, đọc lại các thay đổi rồi xác nhận'])}` },
  { khi: (t) => co(t, 'huy', 'rut', 'rut lai', 'thu hoi') && HO_SO.some((w) => t.includes(w)), trang: ['mine'],
    text: `Để rút lại đề nghị đã gửi:${buoc(['Mở Đề nghị của tôi, bấm vào đề nghị cần rút', 'Bấm Rút lại đề nghị rồi xác nhận. Nút này có khi chưa ai xử lý đề nghị'])}\n\nĐã có người xử lý thì nhờ người đang giữ trả lại hoặc từ chối.` },
  { khi: (t) => co(t, 'nguoi dung', 'tai khoan', 'phan quyen', 'cap quyen', 'vai tro', 'nhan vien moi'),
    quyen: [HT], ai: 'Quản trị hệ thống', trang: ['users'],
    text: `Để thêm người dùng hoặc đổi quyền:${buoc(['Mở Người và đơn vị, bấm Thêm người, nhập họ tên, email rồi chọn đơn vị và vai trò', 'Tạo xong, sao chép tên đăng nhập và mật khẩu tạm để gửi cho người đó', 'Đổi quyền: bấm vào tên người trong danh sách. Vai trò quyết định trang được thấy và hồ sơ được duyệt'])}` },
  { khi: (t) => co(t, 'don vi', 'phong ban') && co(t, 'them', 'tao', 'moi', 'sua', 'doi', 'nguoi duyet'),
    quyen: [HT], ai: 'Quản trị hệ thống', trang: ['users'],
    text: `Để thêm hoặc sửa đơn vị:${buoc(['Mở Người và đơn vị, bấm Thêm đơn vị, nhập tên và chọn người duyệt', 'Đơn vị có sẵn: chọn đơn vị trong danh sách rồi bấm Đổi người duyệt hoặc Đổi tên'])}` },
  { khi: (t) => co(t, 'van ban', 'giay xac nhan', 'pdf', 'ma qr', 'qr'), trang: ['mine'],
    text: `Về văn bản đã cấp:${dong(['Tải PDF: mở đề nghị đã duyệt ở Đề nghị của tôi', 'Thu hồi: đơn vị đã cấp mở trang Văn bản đã cấp, bấm ⋯ rồi Thu hồi và ghi lý do', 'Kiểm tra thật giả: quét mã QR trên văn bản, trang kiểm tra mở ra không cần đăng nhập'])}` },
  { khi: (t) => co(t, 'lien thong', 'ket noi', 'nguon du lieu', 'csv', 'excel') || (co(t, 'du lieu') && co(t, 'tai len', 'nhap', 'noi', 'dua vao')), trang: ['lienThong'],
    // The place by the name it has in this person's own menu (layout/nav.ts faceOf()).
    text: (roles) => `Để nối dữ liệu của một phòng vào hệ thống:${buoc([`Mở ${[BGD, QT, HT].some((r) => roles.includes(r)) ? 'Dữ liệu tổ chức › ' : ''}Dữ liệu của phòng`, 'Bấm Tải tệp lên và chọn tệp Excel hoặc CSV', 'Xem lại điều hệ thống hiểu về từng cột, rồi bấm Đúng rồi, lưu dữ liệu này'])}` },
  { khi: (t) => co(t, 'ten cong ty', 'ten to chuc', 'doi ten', 'tu ngu', 'goi nganh', 'cai dat', 'cai goi'),
    quyen: [BGD, HT], ai: 'Ban Giám đốc hoặc Quản trị hệ thống', trang: ['settings'],
    text: `Trong trang Tên tổ chức:${dong(['Đổi tên tổ chức, số điện thoại và cách gọi, rồi bấm Lưu', 'Thiết lập từ tệp: tạo đơn vị và nhân viên cùng lúc từ bảng Excel, làm theo 4 bước. Phần này chỉ hiện khi tài khoản có cả ba vai trò Ban Giám đốc, Quản trị quy trình và Quản trị hệ thống'])}` },
  { khi: (t) => co(t, 'quy che'), quyen: [BGD, QT], ai: 'Ban Giám đốc hoặc Quản trị quy trình', trang: ['quyChe'],
    text: (roles) => `Để đưa quy chế lên:${buoc([`Mở ${roles.includes(QT) ? 'Quản lý quy trình › ' : ''}Quy chế, bấm Đăng quy chế`, 'Hệ thống tách quy chế thành các Điều và cho thấy điều nào đã có quy tắc trong quy trình, bản mới ảnh hưởng quy trình nào'])}` },
  { khi: (t) => co(t, 'do thi', 'ban sao so'), quyen: [BGD, QT], ai: 'Ban Giám đốc hoặc Quản trị quy trình', trang: ['banSao'],
    text: 'Mở Dữ liệu tổ chức › Tra cứu tổ chức: tìm một mục, bấm vào để thấy nó nối với đơn vị, ngân sách, nhà cung cấp nào; có thể xem như tại một ngày trước đây.' },
  { khi: (t) => co(t, 'chat', 'mattermost', 'nhan tin', 'phong chat'), trang: ['apps'],
    text: `Trong phòng chat của đơn vị (mở từ menu có tên bạn):${dong(['Gõ @placetflow kèm câu hỏi: cả phòng thấy câu trả lời', 'Gõ /hoi kèm câu hỏi: chỉ mình bạn thấy', 'Gõ /tro-giup để xem các lệnh'])}` },
  { khi: (t) => co(t, 'dinh kem', 'bao gia', 'tep', 'file', 'hoa don'), trang: ['catalog', 'tasks'],
    text: `Để đính kèm tệp (báo giá, hóa đơn):${dong(['Khi tạo đề nghị: ở mục đính kèm của biểu mẫu, chọn tệp hoặc kéo thả vào', 'Khi bị trả lại để bổ sung: mở đề nghị đó, thêm tệp rồi bấm Gửi bổ sung'])}` },
]

// chua: no guide fits, and the text says which there are.
export function huongDan(question: string, roles: string[] = [], nguoi: NguoiHoi = {}): { text: string; trang: TrangLink[]; chua?: true } | null {
  const t = spaced(question)
  if (hoiNhacNgay(question)) {
    if (!nguoi.truong && !roles.includes(QT)) return { text: `Việc nhắc ngày kiểm tra, bảo hành hay theo dõi tồn kho làm bằng Sổ dữ liệu. Người tạo được sổ là ${truongCua(nguoi)}, hoặc Quản trị quy trình. Hãy nhờ một trong hai người tạo sổ và chia sẻ cho bạn.`, trang: [] }
    return { text: `Để được nhắc khi đến ngày kiểm tra:${buoc(['Mở Sổ dữ liệu, bấm Tạo sổ rồi dán bảng Excel, hoặc chọn mẫu theo dõi thiết bị', 'Trong sổ cần một cột loại Ngày và một cột Nhóm phụ trách', 'Mở menu ⋯ của sổ, chọn Nhắc đến hạn: chọn cột ngày, giờ nhắc rồi Lưu', 'Đến ngày, dòng đó hiện ở Trang chính của nhóm phụ trách'])}`, trang: [TRANG_KHAC.registers] }
  }
  if (hoiTonKho(question)) {
    return { text: `Trợ lý chưa đọc được số lượng hàng. Số còn trong kho nằm ở Sổ dữ liệu:${buoc(['Mở Sổ dữ liệu, bấm vào sổ của kho', 'Gõ tên món vào ô Tìm trong sổ'])}\n\nKhông thấy sổ đó thì nhờ phòng đang giữ món này chia sẻ sổ cho bạn.`, trang: [TRANG_KHAC.registers] }
  }
  const xong = daGui(t)
  if (xong) {
    // Whoever approves has refused requests of others too, and those stand elsewhere.
    const them = xong === 'tuChoi' && nguoi.truong ? '\n\nĐề nghị của người khác mà bạn đã từ chối nằm ở Việc cần làm › Đã xử lý.' : ''
    return { text: DA_XONG[xong].text + them, trang: DA_XONG[xong].trang.map((k) => TRANG[k]) }
  }
  // "Đề nghị của tôi đến đâu rồi" asks where to look, with or without "làm sao".
  if (timCuaToi(question)) {
    return { text: HUONG_DAN[2].text, trang: HUONG_DAN[2].trang.map((k) => TRANG[k]) }
  }
  // A group approval asked away from the inbox: the inbox's assistant prepares it (tro-ly/dan-duong.ts), here nothing runs.
  if (/^ duyet (het|cac|tat ca|nhung|loat) /.test(t)) {
    return { text: 'Việc duyệt theo nhóm làm ở Việc cần làm: mở trang đó rồi nhắn lại câu này, trợ lý lọc các hồ sơ không có vấn đề và chuẩn bị sẵn, bạn xem rồi bấm mới duyệt.', trang: [TRANG.tasks] }
  }
  const khac = CACH_RONG.some((w) => t.includes(w)) && HUONG_DAN_KHAC.find((x) => x.khi(t))
  if (khac) {
    if (khac.quyen && !khac.quyen.some((r) => roles.includes(r))) {
      const viec = `Việc này làm ở trang ${TRANG_KHAC[khac.trang[0]!].nhan}, do người có vai trò ${khac.ai} làm; tài khoản của bạn chưa có quyền này.`
      // Whoever gives out the roles is not sent to themself.
      return roles.includes(HT) ? { text: `${viec} Bạn giao được vai trò đó cho mình hoặc cho người khác ở Người và đơn vị.`, trang: [TRANG_KHAC.users] }
        : { text: `${viec} Nếu cần, hãy nhờ quản trị hệ thống cấp vai trò.`, trang: [] }
    }
    if (khac.trang[0] === 'lienThong' && !nguoi.truong && !roles.includes(HT)) return { text: `Việc này do trưởng phòng làm. Hãy gửi tệp cho ${truongCua(nguoi)}.`, trang: [] }
    return { text: typeof khac.text === 'function' ? khac.text(roles) : khac.text, trang: khac.trang.map((k) => TRANG_KHAC[k]) }
  }
  const h = CACH.some((w) => t.includes(w)) && (HO_SO.some((w) => t.includes(w)) || t.includes(' tao sao ') || (MUA.some((w) => t.includes(w)) && !co(t, 'duoc khong', 'co nen', 'nen khong', 'bao nhieu'))) && HUONG_DAN.find((x) => x.khi(t))
  if (h) return { text: h.text, trang: h.trang.map((k) => TRANG[k]) }
  // "How do I…" with no guide and no figure asked for: say what the guides cover, not 10–30 s of the model finding no data.
  if (HOI_CACH.some((w) => t.includes(w)) && !co(t, ...SO_LIEU)) return { text: chuaCoHuongDan(roles, nguoi, loaiHoi(question)), trang: [], chua: true }
  return null
}
const HOI_CACH = [' lam sao ', ' lam the nao ', ' the nao de ', ' huong dan ', ' o dau ', ' vao dau ']
const SO_LIEU = ['bao nhieu', 'ngan sach', 'chi', 'tien', 'han muc', 'dinh muc', 'vuot', 'giam', 'tiet kiem', 'mua', 'tam ung', 'thanh toan', 'tr', 'trieu', 'k', 'nghin']
// Only what this person can do, and whom to ask for the rest.
const chuaCoHuongDan = (roles: string[], nguoi: NguoiHoi, loai: LoaiHoi): string => `Trợ lý chưa có hướng dẫn cho việc này. Trợ lý hướng dẫn được:${dong([
  'tạo, tìm lại, theo dõi, sửa, bổ sung, rút đề nghị; đính kèm tệp', 'duyệt đề nghị chờ bạn', 'văn bản đã cấp: tải, kiểm tra mã QR',
  ...(nguoi.truong || roles.includes(HT) ? ['đưa dữ liệu của phòng vào'] : []), ...(nguoi.truong || roles.includes(QT) ? ['sổ nhắc ngày kiểm tra'] : []),
  ...(roles.includes(QT) ? ['thêm hoặc sửa quy trình, quy chế'] : []), ...(roles.includes(HT) ? ['thêm người, vai trò, đơn vị'] : []),
  ...(roles.includes(BGD) ? ['đổi tên tổ chức, thiết lập từ tệp'] : [])])}\n${loai === 'khac' ? 'Việc khác' : 'Việc này'}, hãy hỏi ${hoiAi(loai, { ...nguoi, vaiTro: roles })}.`

// Small talk: a greeting, who the assistant is, what it does, thanks. The whole message must be one of these, a few words.
const XA_GIAO = new Set('ban em anh chi a oi nhe nha nhieu lam tro ly placetflow minh toi voi day la co the gi'.split(' '))
const CHAO = [['xin chao', 'chao', 'hello', 'hi', 'alo'], ['la ai', 'ten gi'], ['lam duoc gi', 'giup duoc gi', 'lam gi duoc', 'biet lam gi', 'lam nhung gi'], ['cam on', 'thank', 'thanks']]
export function chaoHoi(question: unknown): string | null {
  const t = ` ${wordsOf(question).map((x) => x.w).join(' ')} `
  if (t.trim().split(' ').length > 8) return null
  const kind = CHAO.findIndex((ws) => ws.some((w) => t.includes(` ${w} `)))
  if (kind < 0) return null
  let rest = t
  for (const w of CHAO[kind]) rest = rest.replaceAll(` ${w} `, ' ')
  if (rest.trim().split(' ').some((w) => w && !XA_GIAO.has(w) && !CHAO.flat().includes(w))) return null
  if (kind === 3) return 'Không có gì ạ. Cần tra gì thêm bạn cứ hỏi.'
  return `${kind === 0 ? 'Chào bạn. ' : ''}Mình là trợ lý của hệ thống. Mình làm được:${dong(['tra chi tiêu, ngân sách, đề nghị trong phạm vi bạn được xem, kèm nguồn',
    'giải thích vì sao hồ sơ hay bị trả lại hoặc từ chối', 'soạn sẵn đề nghị khi bạn nói việc cần chi, sau khi kiểm tra ngân sách',
    'ở Việc cần làm: gợi ý việc nên duyệt trước, chuẩn bị duyệt theo nhóm', 'hướng dẫn cách dùng các trang'])}`
}

// A question about the open page that its facts answer as they stand (ngu-canh.ts): { text, ids } or null for the model.
// Read with the slips people make when they type fast: "đề ngị", "ko", "dc".
const GO_SAI: Array<[RegExp, string]> = [[/ (?:de|dde) ?(?:ngi|nghj|nghii|ngih|nhgi|nghi) /g, ' de nghi '], [/(?<!\d) (?:ko|k|hok|khg|kg) /g, ' khong '], [/ (?:dc|duocj|duoc) /g, ' duoc '],
  [/ (?:lm|lamf) /g, ' lam '], [/ (?:cahc|cachs|cahs) /g, ' cach '], [/ (?:tu|tuwf) (?:troi|chooi|choii|coi) /g, ' tu choi '], [/ (?:nhu )?(?:tn|nt nao|nhu nao) /g, ' the nao '], [/ (?:guwi|guir) (nham|lai) /g, ' gui $1 '], [/ (?:suar|suwa|xua) /g, ' sua ']]
const spaced = (s: unknown): string => GO_SAI.reduce((t, [re, w]) => t.replace(re, w), ` ${wordsOf(s).map((x) => x.w).join(' ')} `)
export function traLoiTrang(question: string, facts: DuongTatFact[]): { text: string; ids: string[] } | null {
  const t = spaced(question)
  const has = (...ws: string[]): boolean => ws.some((w) => t.includes(` ${w} `))
  if (has('tinh the nao', 'tinh sao', 'tinh ra sao', 'cach tinh')) {
    const seen = new Set<string>()
    // A figure card is named by its own label; any other fact by what it is ("Kiểm tra theo quy tắc", not its value "Đạt").
    const all = facts.map((f) => ({ f, nhan: f.loai === 'Thẻ số liệu' ? f.ten! : f.loai!, how: valueOf(f, 'Cách tính') }))
      .filter((x) => x.how && !seen.has(x.nhan) && seen.add(x.nhan))
    // The card the question names: the most of its label's words in the question, at least three ("Hồ sơ kết thúc" → "Hồ sơ kết thúc trong kỳ").
    const score = (x: { nhan: string }): number => spaced(x.nhan).trim().split(' ').filter((w) => t.includes(` ${w} `)).length
    const best = Math.max(0, ...all.map(score))
    const named = best >= 3 ? all.filter((x) => score(x) === best) : []
    const list = (named.length ? named : all).slice(0, 6)
    if (!list.length) return null
    const lines = list.map((x) => `${x.nhan}: ${x.how}`)
    return { text: lines.length === 1 ? lines[0] : `Cách tính các con số trên trang:${dong(lines)}`, ids: list.map((x) => x.f.id) }
  }
  if (!has('nay')) return null
  const ns = facts.find((f) => f.id === 'trang:ngan-sach')
  if (ns && has('ngan sach') && has('vuot', 'du', 'het')) {
    const v = (n: string): string | null => valueOf(ns, n)
    const ket = v('Vượt') ? `Có. Nếu duyệt hồ sơ này (${v('Hồ sơ này')}), ngân sách của đơn vị chịu chi vượt ${v('Vượt')}`
      : `Không. Nếu duyệt hồ sơ này (${v('Hồ sơ này')}), ngân sách của đơn vị chịu chi còn ${v('Còn lại')}`
    return { text: `${ket} (hạn mức năm ${v('Hạn mức năm')}, đã duyệt ${v('Đã duyệt')}, đang chờ duyệt ${v('Đang chờ duyệt')}).`, ids: [ns.id] }
  }
  if (has('giong', 'tuong tu')) {
    const sims = facts.filter((f) => f.loai === 'Hồ sơ gần giống')
    if (!sims.length) return { text: 'Trang này chưa có hồ sơ gần giống để so.', ids: [] }
    const item = (f: DuongTatFact): string => `${f.ten} (${[!has('da duyet', 'duoc duyet') && valueOf(f, 'Trạng thái'), valueOf(f, 'Số tiền')].filter(Boolean).join(', ')})`
    if (!has('da duyet', 'duoc duyet')) return { text: `${sims.length} hồ sơ gần giống hồ sơ này:${dong(sims.slice(0, 3).map(item))}`, ids: sims.slice(0, 3).map((f) => f.id) }
    const ok = sims.filter((f) => valueOf(f, 'Trạng thái') === 'Đã duyệt')
    if (!ok.length) return { text: `Trong ${sims.length} hồ sơ gần giống, chưa có hồ sơ nào đã duyệt.`, ids: sims.slice(0, 3).map((f) => f.id) }
    return { text: `${ok.length} hồ sơ đã duyệt gần giống hồ sơ này:${dong(ok.slice(0, 3).map(item))}`, ids: ok.slice(0, 3).map((f) => f.id) }
  }
  return null
}

const valueOf = (f: DuongTatFact | null | undefined, name: string): string | null => f?.chiTiet?.find((l) => l.startsWith(`${name}: `))?.slice(name.length + 2) ?? null
const amountOf = (s: unknown): number => Number(String(s).replace(/\D/g, '')) || 0
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

// The suppliers of the completed requests the asker may read, by amount; with none, who sees those of the whole organization.
function nhaCungCap(step: RawPlanStep, facts: DuongTatFact[]): { text: string; ids: string[] } | null {
  const all = facts[0]
  if (all?.ten !== 'Tất cả') return null
  const ky = step.nam || step.thoi_gian ? periodText({ nam: step.nam as number | undefined, thoi_gian: step.thoi_gian as string | undefined }) : 'từ trước đến nay'
  const dau = step.don_vi ? valueOf(all, 'Phạm vi') ?? ky : ky
  // Without a time the total holds more than any figure of the overview: say from when, and what else is in it.
  const since = valueOf(all, 'Có dữ liệu từ năm')
  const rows = facts.slice(1).filter((f) => f.ten && f.ten !== 'Không rõ' && valueOf(f, 'Tổng tiền') !== null)
    .sort((a, b) => amountOf(valueOf(b, 'Tổng tiền')) - amountOf(valueOf(a, 'Tổng tiền')))
  if (!rows.length) return { text: `Trong các đề nghị đã hoàn thành bạn được xem, ${dau}, chưa có đề nghị nào ghi nhà cung cấp.`, ids: [all.id] }
  const item = (f: DuongTatFact): string => `${f.ten}: ${valueOf(f, 'Tổng tiền')}, ${valueOf(f, 'Số đề nghị')} đề nghị`
  const [top, ...rest] = rows.slice(0, 4)
  return { text: `Mua nhiều nhất theo số tiền, ${dau}: ${item(top!)}.${rest.length ? ` Tiếp theo:${dong(rest.map(item))}\n` : ' '}${since ? `Số này gồm mọi khoản có trong dữ liệu tổ chức từ năm ${since}, kể cả khoản chi cũ không gửi qua hệ thống, nên có thể nhiều hơn số trên trang Tổng quan. ` : ''}Chỉ tính các đề nghị đã hoàn thành mà bạn được xem.`,
    ids: [all.id, ...rows.slice(0, 4).map((f) => f.id)] }
}

// One sentence or two per step, from the facts' own strings; only the largest group is chosen here, no number is made.
const SAY: Record<string, ((step: RawPlanStep, facts: DuongTatFact[], canhNganSach: boolean) => { text: string; ids: string[] } | null) | undefined> = {
  tim_ho_so(step, facts) {
    if (step.sap_xep !== 'so_tien') return null
    const rows = facts.filter((f) => valueOf(f, 'Số tiền') !== null)
    if (!rows.length) return { text: 'Không có đề nghị nào khớp trong dữ liệu bạn được xem.', ids: [] }
    const item = (f: DuongTatFact): string => `${f.ten} (${[valueOf(f, 'Số tiền'), valueOf(f, 'Đơn vị'), valueOf(f, 'Trạng thái')?.toLowerCase()].filter(Boolean).join(', ')})`
    const [top, ...rest] = rows.slice(0, 3)
    return { text: `Lớn nhất: ${item(top)}.${rest.length ? ` Tiếp theo:${dong(rest.map(item))}` : ''}`, ids: rows.slice(0, 3).map((f) => f.id) }
  },
  tong_hop(step, facts, canhNganSach) {
    if (step.nhom_theo === 'nha_cung_cap') return nhaCungCap(step, facts)
    const all = facts[0]
    if (all?.ten !== 'Tất cả') return null
    const scope = valueOf(all, 'Phạm vi')
    const status = valueOf(all, 'Trạng thái dữ liệu')
    if (status && /không có đề nghị nào/i.test(status)) {
      return { text: `${scope ? cap(scope) : 'Mọi đề nghị'}: không có đề nghị nào trong dữ liệu bạn được xem.`, ids: [all.id] }
    }
    const confirmed = valueOf(all, 'Căn cứ xác nhận')
    const n = valueOf(all, 'Số đề nghị')
    const tien = valueOf(all, 'Tổng tiền')
    // Confirmed 0 đ from a matching Budget row (decidedAt, full year): never claim a request count across unreadable processes.
    if (n === null && tien === '0 đ' && confirmed) {
      const budgetFact = facts.find((f) => f.kind === 'Budget')
      return {
        text: `${scope ? cap(scope) : 'Mọi đề nghị'}: đã duyệt 0 đ (${confirmed.toLowerCase()}).`,
        ids: budgetFact ? [all.id, budgetFact.id] : [all.id],
      }
    }
    if (n === null || tien === null) return null
    // None found may be none the asker may see (another unit's spending): said so, never "0 đ" as if it spent nothing.
    if (n === '0') {
      if (confirmed) return { text: `${scope ? cap(scope) : 'Mọi đề nghị'}: 0 đề nghị, tổng 0 đ (${confirmed.toLowerCase()}).`, ids: [all.id] }
      return { text: `${scope ? cap(scope) : 'Mọi đề nghị'}: không có đề nghị nào trong dữ liệu bạn được xem.`, ids: [all.id] }
    }
    const partial = Boolean(valueOf(all, 'Lưu ý phạm vi'))
    let text = partial
      ? `Trong các hồ sơ bạn được xem, tổng là ${tien} (${n} đề nghị${scope ? `; ${scope}` : ''}).`
      : `${scope ? cap(scope) : 'Mọi đề nghị bạn được xem'}: ${n} đề nghị, tổng ${tien}.`
    const ids = [all.id]
    const nhom = facts.slice(1).filter((f) => f.ten && f.ten !== 'Không rõ' && valueOf(f, 'Tổng tiền') !== null)
    // Beside the budgets of all units: what each of them spent, not only the most.
    if (canhNganSach && step.nhom_theo === 'don_vi' && nhom.length) {
      return { text: `${text.replace(/\.$/, ':')}${dong(nhom.map((f) => `${f.ten}: ${valueOf(f, 'Tổng tiền')}`))}`, ids: [...ids, ...nhom.map((f) => f.id)] }
    }
    if (step.nhom_theo) {
      const top = nhom
        .reduce<DuongTatFact | null>((best, f) => (!best || amountOf(valueOf(f, 'Tổng tiền')) > amountOf(valueOf(best, 'Tổng tiền')) ? f : best), null)
      if (top) {
        text += ` Nhiều nhất: ${top.ten} (${valueOf(top, 'Tổng tiền')}).`
        ids.push(top.id)
      }
    }
    return { text, ids }
  },
  ngan_sach(step, facts) {
    const rows = facts.filter((f) => valueOf(f, 'Hạn mức') !== null)
    if (!rows.length) return null
    if (step.sap_het) {
      const hetTruoc = rows.filter((f) => valueOf(f, 'Dự kiến hết')?.endsWith(', hết trước cuối năm'))
      if (!hetTruoc.length) {
        const first = rows[0]
        const donVi = valueOf(first, 'Đơn vị') ?? first.ten
        const duKien = valueOf(first, 'Dự kiến hết')?.replace(/, không hết trước cuối năm$/, '')
        const more = duKien && duKien !== 'chưa phát sinh chi gần đây' ? ` Sớm nhất hiện là ${donVi} (${duKien}).` : ''
        return { text: `Không có đơn vị nào dự kiến hết ngân sách trước cuối năm.${more}`, ids: [first.id] }
      }
      const describe = (f: DuongTatFact): { donVi: string | undefined; tyLe: string | null; duKien: string | null } => ({
        donVi: valueOf(f, 'Đơn vị') ?? f.ten,
        tyLe: valueOf(f, 'Tỷ lệ hạn mức'),
        duKien: valueOf(f, 'Dự kiến hết'),
      })
      const top = describe(hetTruoc[0])
      const head = `Đơn vị dự kiến hết ngân sách sớm nhất là ${top.donVi}${top.tyLe ? `: ${top.tyLe}` : ''}.`
      const rate = top.duKien ? ` Theo tốc độ chi, ${top.duKien}.` : ''
      const others = hetTruoc.slice(1, 3).map((f) => {
        const d = describe(f)
        return `${d.donVi} (${[d.tyLe, d.duKien].filter(Boolean).join('; ')})`
      })
      const tail = others.length ? ` Ngoài ra còn hết trước cuối năm:${dong(others)}` : ''
      return { text: `${head}${rate}${tail}`, ids: hetTruoc.slice(0, 3).map((f) => f.id) }
    }
    // What is left now comes first, the same "còn" as on the overview; what the waiting requests would make of it is said as that.
    const say = (f: DuongTatFact, ten: string): string => {
      const [limit, approved, pending] = ['Hạn mức', 'Đã duyệt', 'Đang chờ'].map((k) => amountOf(valueOf(f, k))) as [number, number, number]
      const left = limit - approved, sau = left - pending
      return `${ten}: đã duyệt ${vnd(approved)} trên ${vnd(limit)}, ${left < 0 ? `vượt ${vnd(-left)}` : `còn ${vnd(left)}`}.${pending ? ` Nếu duyệt hết ${vnd(pending)} đang chờ thì ${sau < 0 ? `thiếu ${vnd(-sau)}` : `còn ${vnd(sau)}`}.` : ''}`
    }
    return { text: rows.length === 1 ? say(rows[0]!, rows[0]!.ten!) : `Ngân sách năm ${valueOf(rows[0], 'Năm') ?? step.nam} của ${rows.length} đơn vị bạn được xem:${dong(rows.map((f) => say(f, f.ten!.replace(/^Ngân sách | \d{4}$/g, ''))))}`,
      ids: rows.map((f) => f.id) }
  },
  ly_do(step, facts) {
    const all = facts.find((f) => f.kind === 'LyDo' && f.ten === 'Tất cả')
    const n = valueOf(all, 'Số đề nghị có ghi lý do')
    if (n === null) return null
    const top = facts.filter((f) => f.kind === 'LyDo' && f !== all && f.ten && valueOf(f, 'Số đề nghị') !== null).slice(0, 3)
    const scope = valueOf(all, 'Phạm vi')
    const head = `${scope ? cap(scope) : 'Mọi đề nghị bạn được xem'}: ${n} đề nghị có ghi lý do.`
    if (!top.length) return { text: head, ids: [all!.id] }
    return { text: `${head} Hay gặp nhất:${dong(top.map((f) => `${f.ten} (${valueOf(f, 'Số đề nghị')} đề nghị)`))}`, ids: [all!.id, ...top.map((f) => f.id)] }
  },
  viec_cho(step, facts) {
    const tong = facts.find((f) => f.id === 'viec-cho:tong')
    const thuTu = facts.find((f) => f.id === 'viec-cho:thu-tu')
    const n = valueOf(tong, 'Số việc')
    if (n === null || !thuTu) return null
    if (step.loc) {
      if (Number(n) === 0) return { text: 'Bạn không có việc nào cần làm.', ids: [tong!.id] }
      // Reuse the eligibility conclusion computed in viec-cho.ts; fall back to chiTiet lines only for synthetic facts without one.
      const tasks = facts.filter((f) => f.kind === 'Task')
      const why = (f: DuongTatFact): string | null => {
        if (f.duyetNhanh && typeof f.duyetNhanh.du === 'boolean') {
          return f.duyetNhanh.du ? null : (f.duyetNhanh.lyDo || 'cần mở hồ sơ xem riêng')
        }
        const dn = valueOf(f, 'Duyệt nhanh')
        if (dn === 'Có') return null
        if (dn?.startsWith('Không')) {
          const m = /^Không \((.+)\)$/.exec(dn)
          return m ? m[1] : 'cần mở hồ sơ xem riêng'
        }
        const rv = valueOf(f, 'Bước duyệt')
        if (rv === 'Không') return 'không phải bước duyệt, hãy mở hồ sơ để xử lý'
        if (rv !== 'Có') return 'chưa xác nhận được bước duyệt, hãy mở hồ sơ'
        const lv = valueOf(f, 'Tác động')
        if (lv === 'Chưa tính được') return 'chưa tính được tác động, hãy mở xem riêng'
        if (valueOf(f, 'Vượt ngân sách')) return 'vượt ngân sách'
        if (lv === 'Cao' || lv === 'Nghiêm trọng') return `tác động ${lv}`
        if (valueOf(f, 'Kết quả kiểm tra') === 'Chưa có nhận xét') return 'nội dung chưa được đọc trước'
        if (!['Đạt quy tắc', 'Không thấy vấn đề'].includes(valueOf(f, 'Kết quả kiểm tra')!)) return 'chưa đạt kiểm tra tự động'
        return null
      }
      const hit = tasks.filter((f) => (step.loc === 'vuot' ? valueOf(f, 'Vượt ngân sách') : !why(f)))
      const scope = Number(n) > tasks.length ? `${tasks.length} việc mới nhất (bạn có ${n} việc)` : `${n} việc đang chờ`
      const ids = [tong!.id, ...hit.map((f) => f.id)]
      if (step.loc === 'vuot') {
        return hit.length ? { text: `${hit.length} trong ${scope} làm vượt ngân sách nếu duyệt:${dong(hit.map((f) => `${f.ten}: vượt ${valueOf(f, 'Vượt ngân sách')}`))}`, ids }
          : { text: `Không việc nào trong ${scope} làm vượt ngân sách.`, ids }
      }
      if (hit.length) {
        const allLow = hit.every((f) => valueOf(f, 'Tác động') === 'Thấp')
        const allBudgetOk = hit.every((f) => valueOf(f, 'Còn lại sau khi duyệt') !== null && !valueOf(f, 'Vượt ngân sách'))
        const quals = ['đạt kiểm tra', ...(allLow ? ['tác động Thấp'] : []), ...(allBudgetOk ? ['trong ngân sách'] : [])]
        return { text: `${hit.length} trong ${scope} duyệt nhanh được (${quals.join(', ')}):${dong(hit.map((f) => f.ten!))}`, ids }
      }
      const count = new Map<string | null, number>()
      for (const f of tasks) count.set(why(f), (count.get(why(f)) ?? 0) + 1)
      return { text: `Chưa có việc nào trong ${scope} duyệt nhanh được:${dong([...count].map(([w, k]) => `${k} việc ${w}`))}`, ids }
    }
    const lines = thuTu.chiTiet!.slice(0, 3)
    // The lines are numbered already (viec-cho.ts): one per line, no bullet.
    return { text: `Bạn có ${n} việc cần làm.${lines.length ? ` Thứ tự gợi ý:${dong(lines, '')}` : ''}`, ids: [tong!.id, ...(lines.length ? [thuTu.id] : [])] }
  },
}

// Shared detector for explicit per-unit grouping ("theo phòng", "theo đơn vị", "chia theo từng phòng", ...),
// ensuring fixed and model paths apply the exact same distinction against default by=unit.
export function coChiaTheoDonVi(question: unknown): boolean {
  const t = spaced(question)
  if (THEO_PHONG_MINH_RE.test(t)) return false
  return CHIA_DON_VI_PHRASES.some((p) => t.includes(` ${p} `))
}

// Distinguishes whether an unfiltered-unit question asks for an overall total ('tong'),
// a per-unit comparison ('so-sanh'), or both the RPC total followed by per-unit details ('tong-va-don-vi').
export function kieuTongHopDonVi(question: unknown): KieuTongHopDonVi {
  const t = spaced(question)
  const has = (...ps: string[]): boolean => ps.some((p) => t.includes(` ${p} `))
  const chiaDonVi = coChiaTheoDonVi(question)
  const soSanhDonVi = has(
    'so sanh', 'giua cac phong', 'giua cac don vi', 'giua cac bo phan',
    'phong nao', 'don vi nao', 'bo phan nao', 'ban nao',
  )
  const hoiTong = has('tong', 'tong cong', 'tong so', 'tat ca bao nhieu', 'ca cong ty')
  if (chiaDonVi) return hoiTong ? 'tong-va-don-vi' : 'so-sanh'
  if (soSanhDonVi) return hoiTong && has('chia', 'chi tiet', 'tung phong', 'tung don vi') ? 'tong-va-don-vi' : 'so-sanh'
  return 'tong'
}

// Renders an unfiltered-unit aggregate total directly from the RPC's top-level count & amount (never summing groups).
export function vietTongHop(r: StepRunLike | null | undefined): { text: string; trichDan: string[]; tong: TongHopSummary } | null {
  const t = r?.tong
  if (!t || r.failed || t.donVi || t.soTien === null || t.soDeNghi <= 0) return null
  const moTa = t.trangThai === STATUS_LABEL.approved.toLowerCase()
    ? ['tổng chi', t.boLocKhac, 'của các đề nghị hoàn thành', t.ky].filter(Boolean).join(' ')
    : t.trangThai
      ? ['tổng đề nghị', t.boLocKhac, t.trangThai, t.ky].filter(Boolean).join(' ')
      : ['tổng', t.boLocKhac, t.ky].filter(Boolean).join(' ')
  const text = t.phamViXem === 'mot-phan'
    ? `Trong các hồ sơ bạn được xem, ${moTa} là ${vnd(t.soTien)} từ ${t.soDeNghi} đề nghị.`
    : `${cap(moTa)} là ${vnd(t.soTien)} từ ${t.soDeNghi} đề nghị.`
  return { text, trichDan: t.nguonId ? [t.nguonId] : [], tong: t }
}

// Structured multi-unit comparison (or total + per-unit breakdown) from tong_hop results:
// binds amount, period, view scope, basis, and source to each unit; never hijacks a total-only default by=unit query.
export function vietSoSanhDonVi(ran: ReadonlyArray<StepRunLike | null | undefined>): { text: string; trichDan: string[]; rows: DongSoSanh[]; tong?: TongHopSummary } | null {
  if (!Array.isArray(ran) || !ran.length || ran.some((r) => !r || r.failed)) return null
  let rows: DongSoSanh[] | null = null
  let kemTong = false
  if (ran.length >= 2) {
    if (!ran.every((r) => Array.isArray(r!.dongSoSanh) && r!.dongSoSanh.length === 1 && r!.dongSoSanh[0]?.maNhom)) return null
    const picked = ran.map((r) => r!.dongSoSanh![0])
    if (new Set(picked.map((d) => d.maNhom)).size < 2) return null
    rows = picked
  } else {
    const r0 = ran[0]
    if (r0?.kieuHienThi === 'tong') return null
    const list = r0?.dongSoSanh
    if (r0?.kieuHienThi === 'tong-va-don-vi') {
      if (!Array.isArray(list) || !list.length || !r0.tong) return null
      rows = list
      kemTong = true
    } else {
      if (!Array.isArray(list) || list.length < 2) return null
      if (new Set(list.map((d) => d.maNhom).filter(Boolean)).size < 2) return null
      if (!list.some((d) => d.phamViXem === 'day-du' || d.phamViXem === 'mot-phan')) return null
      rows = list
    }
  }
  const allPartial = rows.every((d) => d.phamViXem === 'mot-phan' && !d.xacNhanKhong)
  const hasPartial = rows.some((d) => d.phamViXem === 'mot-phan' && !d.xacNhanKhong)
  const hasFullOrConfirmed = rows.some((d) => d.phamViXem === 'day-du' || d.xacNhanKhong)
  const lines = rows.map((d) => {
    const meta = [d.boLocKhac, d.trangThai, d.ky].filter(Boolean).join(', ')
    const head = meta ? `${d.nhom} (${meta})` : d.nhom
    if (d.soDeNghi === 0 && !d.xacNhanKhong) {
      return `${head}: trong các hồ sơ bạn được xem không có đề nghị nào khớp; chưa có căn cứ xác nhận không phát sinh chi.`
    }
    if (d.xacNhanKhong && d.xacNhanBoi === 'budget') {
      const basis = d.canCu ?? `sổ ngân sách${d.ky ? ` ${d.ky}` : ''}, tính theo ngày quyết định`
      return `${head}: đã duyệt 0 đ (theo ${basis}).`
    }
    if (d.phamViXem === 'mot-phan') {
      return `${head}: trong các hồ sơ bạn được xem, tổng là ${vnd(d.soTien!)} (${d.soDeNghi} đề nghị).`
    }
    if (d.phamViXem === 'day-du') {
      return `${head}: toàn bộ hồ sơ của đơn vị gồm ${d.soDeNghi} đề nghị, tổng là ${vnd(d.soTien!)}.`
    }
    return `${head}: ${d.soDeNghi} đề nghị, tổng là ${vnd(d.soTien!)}.`
  })
  if (kemTong) {
    const tongPart = vietTongHop(ran[0])
    if (!tongPart) return null
    const groupCount = rows.reduce((s, d) => s + (Number(d.soDeNghi) || 0), 0)
    const groupAmount = rows.reduce((s, d) => s + (Number(d.soTien) || 0), 0)
    const biGioiHan = groupCount < ran[0]!.tong!.soDeNghi || groupAmount < ran[0]!.tong!.soTien!
    const scopeTail = allPartial
      ? 'chỉ tính trên các hồ sơ bạn được xem ở từng đơn vị'
      : hasPartial && hasFullOrConfirmed
        ? 'lưu ý phạm vi xem khác nhau giữa các đơn vị'
        : ''
    const detailHeader = biGioiHan
      ? `Chi tiết các đơn vị dẫn đầu (danh sách nhóm được giới hạn, tổng phía trên lấy trực tiếp từ kết quả tổng hợp${scopeTail ? `; ${scopeTail}` : ''}):`
      : `Chi tiết theo từng đơn vị${scopeTail ? ` (${scopeTail})` : ''}:`
    return {
      text: `${tongPart.text} ${detailHeader}${dong(lines)}`,
      trichDan: [...new Set([...tongPart.trichDan, ...rows.flatMap((d) => d.nguonIds ?? [])])],
      rows,
      tong: ran[0]!.tong!,
    }
  }
  const header = allPartial
    ? 'So sánh theo đơn vị (chỉ tính trên các hồ sơ bạn được xem ở từng đơn vị):'
    : hasPartial && hasFullOrConfirmed
      ? 'So sánh theo đơn vị (lưu ý phạm vi xem khác nhau giữa các đơn vị):'
      : 'So sánh theo đơn vị:'
  return {
    text: `${header}${dong(lines)}`,
    trichDan: [...new Set(rows.flatMap((d) => d.nguonIds ?? []))],
    rows,
  }
}

// plan: the raw steps of ketHoach; ran: what each step read ({ facts, failed? }); trong: what to say of a step that found nothing.
// { text, trichDan } or null when a fact is missing.
export function vietTraLoi(plan: ReadonlyArray<RawPlanStep | null | undefined>, ran: ReadonlyArray<StepRunLike | null | undefined>, trong: ReadonlyArray<string | null> = []): { text: string; trichDan: string[] } | null {
  if (!Array.isArray(plan) || !Array.isArray(ran) || !plan.length || plan.length !== ran.length || ran.some((r) => !r || r.failed)) return null
  if (plan.every((s) => s?.cong_cu === 'tong_hop')) {
    const soSanh = vietSoSanhDonVi(ran)
    if (soSanh) return { text: soSanh.text, trichDan: soSanh.trichDan }
    if (ran.length === 1 && (ran[0]!.kieuHienThi === 'tong' || (ran[0]!.kieuHienThi === 'tong-va-don-vi' && !ran[0]!.dongSoSanh?.length)) && !plan[0]?.nhom_theo && ran[0]!.partialScope) {
      const tongAns = vietTongHop(ran[0])
      if (tongAns) return { text: tongAns.text, trichDan: tongAns.trichDan }
    }
  }
  const coNganSach = plan.some((s) => s?.cong_cu === 'ngan_sach')
  const parts = plan.map((s, i) => (trong[i] ? { text: trong[i]!, ids: [] } : null) ?? SAY[s?.cong_cu as string]?.(s!, ran[i]!.facts ?? [], coNganSach) ?? null)
  if (parts.some((p) => !p)) return null
  return { text: [...new Set(parts.map((p) => p!.text))].join(coNganSach ? '\n' : ' '), trichDan: [...new Set(parts.flatMap((p) => p!.ids))] }
}

// SPDX-License-Identifier: Apache-2.0
// Layer 1 of the assistant's actions (spec .ke-hoach/2026-11-12-tro-ly-lam-giup-thiet-ke.md): a reviewer's sentence and the page it
// is said on → one of the fixed actions with its slots, by code alone. Pure. A question goes to Hỏi đáp ('hoi-dap'); an action
// word the rules cannot settle is 'khong-ro', which the model may then read (phan-loai.ts). Nothing here runs anything.
import { fold, khoangTien } from './so-tien.ts'
import { hoiNhacNgay, huongDan } from '../ekg/duong-tat.ts'
import { nhanKhaNang } from './kha-nang.ts'
import type { NhanViecResult, PageRef, QuyetDinhSoan } from './types.ts'

const PAGES = new Set(['hop-viec', 'ho-so', 'tong-quan'])
const LY_DO_MAX = 300
const NGUOI_MAX = 60

// Word-bounded matching on the folded sentence, padded so every word has a space on both sides.
const wordsOf = (f: string): string => ` ${f.replace(/[^a-z0-9]+/g, ' ').trim()} `
const has = (w: string, ...phrases: string[]): boolean => phrases.some((p) => w.includes(` ${p} `))

const XEP = [/ (nen|can) (duyet|lam|xu ly) (gi|cai gi|cai nao|viec nao|ho so nao|de nghi nao) truoc /, / (viec|ho so|cai|de nghi) nao (nen|can) (duyet|lam|xu ly) truoc /,
  / uu tien /, / xep (viec|thu tu|lai) /]
// "hãy" only with its accent: folded it is "hay" (often), as in "vì sao hay bị trả lại?".
const IMPERATIVE = / (giup|di|nhe|nha|dum|ho toi|cho toi) /
const HAY = /(?<!\p{L})hãy(?!\p{L})/iu
const QUESTION_END = / (bao nhieu|vi sao|tai sao|the nao|lam sao|chua|gi|nao|khong|dau) $/
// A sentence about buying or a budget is Hỏi đáp's (it drafts the request), never an action on the inbox.
const ASK = / (mua|ngan sach|bao nhieu|la gi|tai sao|vi sao) /
const NOT_APPROVE = ['khong duyet', 'chua duyet', 'da duyet', 'duoc duyet', 'dang duyet', 'duyet chua', 'nguoi duyet', 'buoc duyet', 'cho duyet']
const MANY = / (giup|het|nhanh|cac|nhung|tat ca|loat|di|nhe|dum|ho toi|may (ho so|de nghi|viec)) /
const ACTION = / (duyet|tra lai|tu choi|bo sung|nhac|giao|xep|uu tien) /
// Return or refusal words, longest first so "yêu cầu bổ sung" wins over "bổ sung".
const DECIDE: ReadonlyArray<readonly [string, QuyetDinhSoan]> = [['yeu cau bo sung', 'bo-sung'], ['tra lai', 'bo-sung'], ['tu choi', 'tu-choi'], ['khong duyet', 'tu-choi'], ['bo sung', 'bo-sung']]

// Cuts filler words off both ends of a piece of the sentence. The folded text has one character per character of the NFC
// text, so a position found in one is the same position in the other.
const LEAD = /^[\s,:;.\-]*(?:(?:ho so nay|de nghi nay|viec nay|giup toi|giup|ly do la|ly do|tai vi|boi vi|vi|do)(?![a-z])[\s,:;.\-]*)*/
const TAIL = /(?:[\s,:;.!?\-]*(?:giup toi|giup|di|nhe|nha|dum)(?![a-z]))*[\s,:;.!?\-]*$/
function trimmed(raw: string, f: string, from: number, to: number, max: number): string {
  let a = from
  let b = to
  a += LEAD.exec(f.slice(a, b))![0].length
  b -= TAIL.exec(f.slice(a, b))![0].length
  return raw.slice(a, Math.max(a, b)).trim().slice(0, max)
}

// Where a folded phrase starts as whole words, from position `from` on; -1 if absent.
function at(f: string, phrase: string, from = 0): number {
  const re = new RegExp(`(?<![a-z0-9])${phrase}(?![a-z0-9])`, 'g')
  re.lastIndex = from
  return re.exec(f)?.index ?? -1
}

function giaoTam(raw: string, f: string): { viec: 'giao-tam'; nguoi: string; lyDo: string } {
  const start = at(f, 'giao tam')
  const cho = at(f, 'cho', start)
  const reason = /(?<![a-z0-9])(?:ly do(?: la)?|vi|do)(?![a-z0-9])/g
  reason.lastIndex = cho < 0 ? start : cho
  const r = reason.exec(f)
  let end = r ? r.index : f.length
  if (cho >= 0) {
    const stop = f.slice(cho + 3, end).search(/[,.;]/)
    if (stop >= 0) end = cho + 3 + stop
  }
  return {
    viec: 'giao-tam',
    nguoi: cho < 0 ? '' : trimmed(raw, f, cho + 3, end, NGUOI_MAX),
    lyDo: r ? trimmed(raw, f, r.index + r[0].length, f.length, LY_DO_MAX) : '',
  }
}

function soanYKien(raw: string, f: string): { viec: 'soan-y-kien'; quyetDinh: QuyetDinhSoan; lyDo: string } | null {
  const hits = DECIDE.map(([p, q]): [number, string, QuyetDinhSoan] => [at(f, p), p, q]).filter(([i]) => i >= 0).sort((x, y) => x[0] - y[0] || y[1].length - x[1].length)
  if (!hits.length) {
    const i = at(f, 'thieu')
    return i < 0 ? null : { viec: 'soan-y-kien', quyetDinh: 'bo-sung', lyDo: trimmed(raw, f, i, f.length, LY_DO_MAX) }
  }
  const [i, p, quyetDinh] = hits[0]
  const after = trimmed(raw, f, i + p.length, f.length, LY_DO_MAX)
  return { viec: 'soan-y-kien', quyetDinh, lyDo: after || trimmed(raw, f, 0, i, LY_DO_MAX) }
}

// trang: the page as trangOf() reads it, or null.
export function nhanViec(text: unknown, trang: PageRef | { loai: string } | null | undefined): NhanViecResult {
  if (!trang || !PAGES.has(trang.loai)) return { viec: 'hoi-dap' }
  const raw = String(text ?? '').normalize('NFC')
  if (nhanKhaNang(raw, trang) || hoiNhacNgay(raw)) return { viec: 'hoi-dap' }
  const f = fold(raw)
  // "Nhà cung cấp" folds to "nha", which is also a plea ("duyệt nha").
  const w = wordsOf(f).replaceAll(' nha cung cap ', ' ncc ')
  // Words the rules cannot settle: a question how to do something is Hỏi đáp's, the rest is for the model.
  const unsure = (): NhanViecResult => (huongDan(raw) ? { viec: 'hoi-dap' } : { viec: 'khong-ro' })
  if (has(w, 'giao tam')) return giaoTam(raw, f)
  if (XEP.some((re) => re.test(w))) return { viec: 'xep-viec' }
  const question = /\?\s*$/.test(raw) || QUESTION_END.test(w)
  if (question && !IMPERATIVE.test(w) && !HAY.test(raw)) return { viec: 'hoi-dap' }
  if (has(w, 'nhac')) return { viec: 'nhac' }
  const decide = soanYKien(raw, f)
  if (decide && !(decide.quyetDinh === 'bo-sung' && !has(w, 'tra lai', 'bo sung') && !has(w, 'thieu'))) {
    return trang.loai === 'ho-so' ? decide : unsure()
  }
  if (has(w, 'duyet') && !has(w, ...NOT_APPROVE) && MANY.test(w)) return { viec: 'duyet-nhanh', tien: khoangTien(raw) }
  // Not a question and not about buying: words the rules do not know ("cho qua", "réo"), which the model reads.
  if (ACTION.test(w)) return unsure()
  // A greeting or two words ("xin chào") is no request to act on.
  return ASK.test(w) || w.trim().split(' ').length < 3 ? { viec: 'hoi-dap' } : unsure()
}

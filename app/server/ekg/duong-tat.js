// SPDX-License-Identifier: Apache-2.0
// The fast path of Hỏi đáp: a common question is read in code into the same raw steps the model would plan, and answered from
// the facts alone, so a small local model, or none, still answers it right. Anything not plainly one of these shapes gives null,
// and the model path stays as it was. Pure.
import { foldName } from './concepts.js'

// Words such a question may hold besides catalog names, periods and the phrases below; any other word sends it to the model.
const WORDS = new Set(('co bi la gi cac nhung cua phong minh toi gui chi tieu tien tong cho ve nao nhieu nhat it cao voi va hoac hon '
  + 'trong con dung thuong hay khien da duoc phai hien nay mot duyet dang may so ban tat ca khoan thi roi toan vi').split(' '))
const PHRASES = ['vi sao', 'tai sao', 'ly do', 'nguyen nhan', 'nha cung cap', 'loai chi', 'quy trinh', 'don vi', 'bo phan', 'ngan sach',
  'han muc', 'dinh muc', 'de nghi', 'ho so', 'tu choi', 'bo sung', 'tra lai', 'bao nhieu', 'so sanh', 'cong ty', 'to chuc', 'pho bien',
  'con lai', 'tong cong'].map((p) => p.split(' '))
// Allowed only in a question about the waiting tasks.
const VIEC = new Set(['viec', 'hop', 'nen', 'xem', 'truoc', 'nhanh', 'vuot'])
const STATUS = { 'tu-choi': ['tu choi'], 'bo-sung': ['bo sung'], 'dang-cho': ['dang cho', 'cho duyet'], 'da-duyet': ['da duyet', 'duoc duyet'] }
const GROUP = { loai_chi: ['loai chi nao'], quy_trinh: ['quy trinh nao'], nha_cung_cap: ['nha cung cap nao'],
  don_vi: ['phong nao', 'don vi nao', 'bo phan nao', 'ban nao'], thang: ['thang nao'], quy: ['quy nao'], nam: ['nam nao'] }
const SPENT = ['da chi', 'chi tieu', 'tieu bao nhieu', 'chi bao nhieu', 'da tieu', 'chi nhieu', 'tieu nhieu']
const YEAR = /^20\d\d$/

// Marks every free occurrence of seq in toks as used; how many were found.
function eat(toks, used, seq) {
  let n = 0
  for (let i = 0; i + seq.length <= toks.length; i++) {
    if (!seq.every((w, j) => !used[i + j] && toks[i + j] === w)) continue
    seq.forEach((_, j) => { used[i + j] = true })
    n++
  }
  return n
}

// The unit, process and category the question names (longest name first), or null when one list is named twice.
function namesIn(toks, used, cat) {
  const cands = []
  for (const field of ['don_vi', 'quy_trinh', 'loai_chi']) {
    for (const [code, e] of cat.lists?.[field] ?? []) {
      const seq = foldName(e.name)
      if (!seq.length) continue
      cands.push({ field, code, seq })
      // "Kho vận" names "Phòng Kho vận"; a short rest ("Phòng IT") would catch common words.
      if (field === 'don_vi' && ['phong', 'ban'].includes(seq[0]) && seq.slice(1).join('').length >= 4) cands.push({ field, code, seq: seq.slice(1) })
    }
  }
  cands.sort((a, b) => b.seq.length - a.seq.length)
  const found = {}
  for (const c of cands) {
    if (!eat(toks, used, c.seq)) continue
    if (found[c.field] && found[c.field] !== c.code) return null
    found[c.field] = c.code
  }
  return found
}

// The periods named, as { nam } or { thoi_gian }; null for a period read from today ("tháng này") or years that disagree.
function periodsIn(toks, used, yearNow) {
  const yearAt = (j) => (YEAR.test(toks[j] ?? '') ? [Number(toks[j]), 1]
    : toks[j] !== 'nam' ? [null, 0]
      : YEAR.test(toks[j + 1] ?? '') ? [Number(toks[j + 1]), 2]
        : toks[j + 1] === 'nay' ? [yearNow, 2] : ['ngoai', 'truoc'].includes(toks[j + 1]) ? [yearNow - 1, 2] : [null, 0])
  const subs = []
  const years = []
  for (let i = 0; i < toks.length; i++) {
    if (used[i]) continue
    const w = toks[i]
    if ((w === 'quy' || w === 'thang') && /^\d{1,2}$/.test(toks[i + 1] ?? '')) {
      const n = Number(toks[i + 1])
      if (n < 1 || n > (w === 'quy' ? 4 : 12)) return null
      const [y, k] = yearAt(i + 2)
      subs.push({ w, n, y })
      for (let j = i; j < i + 2 + k; j++) used[j] = true
      i += 1 + k
      continue
    }
    if (['quy', 'thang', 'nam'].includes(w) && toks[i + 1] === 'nao') { used[i] = true; continue }
    if (w === 'quy' && toks[i + 1] === 'trinh') continue
    const [y, k] = yearAt(i)
    if (k) {
      years.push(y)
      for (let j = i; j < i + k; j++) used[j] = true
      i += k - 1
      continue
    }
    if (['quy', 'thang', 'nam'].includes(w)) return null
  }
  const named = new Set([...subs.map((s) => s.y).filter((y) => y !== null), ...years])
  if (!subs.length) return [...named].map((nam) => ({ nam }))
  if (named.size > 1) return null
  const y0 = [...named][0] ?? yearNow
  const out = subs.map((s) => `${s.y ?? y0}-${s.w === 'quy' ? `Q${s.n}` : String(s.n).padStart(2, '0')}`)
  return [...new Set(out)].map((thoi_gian) => ({ thoi_gian }))
}

// question → raw plan steps (validated later by stepOf, like the model's), or null.
export function ketHoach(question, cat, { yearNow, coViecCho = false } = {}) {
  const toks = foldName(question)
  if (!toks.length || toks.length > 30 || !cat?.lists) return null
  const t = ` ${toks.join(' ')} `
  const has = (...ps) => ps.some((p) => t.includes(` ${p} `))
  const used = toks.map(() => false)
  const names = namesIn(toks, used, cat)
  if (!names) return null
  const periods = periodsIn(toks, used, yearNow)
  if (!periods) return null
  for (const p of PHRASES) eat(toks, used, p)
  const rest = toks.filter((w, i) => !used[i] && !WORDS.has(w))

  if (has('hop viec') || (has('viec') && has('nen duyet', 'nen xem', 'duyet truoc', 'xem truoc', 'vuot', 'duyet nhanh', 'dang cho', 'cho duyet'))) {
    return coViecCho && rest.every((w) => VIEC.has(w)) ? [{ cong_cu: 'viec_cho' }] : null
  }
  if (rest.length) return null

  const statuses = Object.keys(STATUS).filter((k) => has(...STATUS[k]))
  const groups = Object.keys(GROUP).filter((k) => has(...GROUP[k]))
  const group = groups.length > 1 ? null : groups.length ? groups[0] : has('nao', 'nhat') ? null : undefined
  const mine = has('minh', 'toi')
  // "Phòng mình" is the asker's unit only when they see one; never with another unit named.
  const unitOk = !mine || (!names.don_vi && cat.lists.don_vi.size === 1)
  const filters = { ...names }
  const budget = has('ngan sach', 'han muc', 'dinh muc')
  const spent = has(...SPENT) || (has('tong tien') && has('da duyet'))

  if (has('vi sao', 'tai sao', 'ly do', 'nguyen nhan')) {
    if (!has('tra lai', 'tu choi', 'bo sung') || groups.length || !unitOk || periods.length > 1 || budget || spent) return null
    const st = statuses.filter((s) => s === 'tu-choi' || s === 'bo-sung')
    const trangThai = st.length === 1 && !has('tra lai') ? st[0] : undefined
    // "Vì sao hay bị trả lại?" names nothing: the model asks back which process.
    if (!trangThai && !Object.keys(names).length && !mine) return null
    return [{ cong_cu: 'ly_do', ...filters, ...(trangThai && { trang_thai: trangThai }), ...periods[0] }]
  }
  if (budget && !spent && !has('de nghi', 'ho so')) {
    if (!has('con', 'bao nhieu', 'da dung') || mine || group !== undefined || statuses.length || filters.quy_trinh || filters.loai_chi) return null
    if (periods.length > 1 || periods[0]?.thoi_gian) return null
    if (!filters.don_vi && cat.lists.don_vi.size > 1) return null
    return [{ cong_cu: 'ngan_sach', ...(filters.don_vi && { don_vi: filters.don_vi }), ...periods[0] }]
  }
  if (budget || has('viec', 'tra lai')) return null
  const twoOk = periods.length < 2 || (periods.length === 2 && has('so sanh', 'voi', 'va'))
  if (spent) {
    if (statuses.some((s) => s !== 'da-duyet') || group === null || !unitOk || !twoOk || (periods.length === 2 && group)) return null
    const base = { cong_cu: 'tong_hop', trang_thai: 'da-duyet', ...filters, ...(group && { nhom_theo: group }) }
    return periods.length ? periods.map((p) => ({ ...base, ...p })) : [base]
  }
  if (has('bao nhieu de nghi', 'bao nhieu ho so', 'may de nghi', 'so de nghi')) {
    if (statuses.length > 1 || group !== undefined || !unitOk || !twoOk) return null
    const base = { cong_cu: 'tong_hop', ...filters, ...(statuses[0] && { trang_thai: statuses[0] }) }
    return periods.length ? periods.map((p) => ({ ...base, ...p })) : [base]
  }
  return null
}

const valueOf = (f, name) => f?.chiTiet?.find((l) => l.startsWith(`${name}: `))?.slice(name.length + 2) ?? null
const amountOf = (s) => Number(String(s).replace(/\D/g, '')) || 0
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

// One sentence or two per step, from the facts' own strings; only the largest group is chosen here, no number is made.
const SAY = {
  tong_hop(step, facts) {
    const all = facts[0]
    const n = valueOf(all, 'Số đề nghị')
    const tien = valueOf(all, 'Tổng tiền')
    if (all?.ten !== 'Tất cả' || n === null || tien === null) return null
    const scope = valueOf(all, 'Phạm vi')
    let text = `${scope ? cap(scope) : 'Mọi đề nghị bạn được xem'}: ${n} đề nghị, tổng ${tien}.`
    const ids = [all.id]
    if (step.nhom_theo) {
      const top = facts.slice(1).filter((f) => f.ten && f.ten !== 'Không rõ' && valueOf(f, 'Tổng tiền') !== null)
        .reduce((best, f) => (!best || amountOf(valueOf(f, 'Tổng tiền')) > amountOf(valueOf(best, 'Tổng tiền')) ? f : best), null)
      if (top) {
        text += ` Nhiều nhất: ${top.ten} (${valueOf(top, 'Tổng tiền')}).`
        ids.push(top.id)
      }
    }
    return { text, ids }
  },
  ngan_sach(step, facts) {
    const rows = facts.filter((f) => valueOf(f, 'Hạn mức') !== null).slice(0, 3)
    if (!rows.length) return null
    const parts = [['hạn mức', 'Hạn mức'], ['đã duyệt', 'Đã duyệt'], ['đang chờ', 'Đang chờ'], ['còn lại', 'Còn lại']]
    return { text: rows.map((f) => `${f.ten}: ${parts.filter(([, k]) => valueOf(f, k) !== null).map(([w, k]) => `${w} ${valueOf(f, k)}`).join(', ')}.`).join(' '),
      ids: rows.map((f) => f.id) }
  },
  ly_do(step, facts) {
    const all = facts.find((f) => f.kind === 'LyDo' && f.ten === 'Tất cả')
    const n = valueOf(all, 'Số đề nghị có ghi lý do')
    if (n === null) return null
    const top = facts.filter((f) => f.kind === 'LyDo' && f !== all && f.ten && valueOf(f, 'Số đề nghị') !== null).slice(0, 3)
    const scope = valueOf(all, 'Phạm vi')
    const head = `${scope ? cap(scope) : 'Mọi đề nghị bạn được xem'}: ${n} đề nghị có ghi lý do.`
    if (!top.length) return { text: head, ids: [all.id] }
    return { text: `${head} Hay gặp nhất: ${top.map((f) => `${f.ten} (${valueOf(f, 'Số đề nghị')} đề nghị)`).join('; ')}.`, ids: [all.id, ...top.map((f) => f.id)] }
  },
  viec_cho(step, facts) {
    const tong = facts.find((f) => f.id === 'viec-cho:tong')
    const thuTu = facts.find((f) => f.id === 'viec-cho:thu-tu')
    const n = valueOf(tong, 'Số việc')
    if (n === null || !thuTu) return null
    const lines = thuTu.chiTiet.slice(0, 3)
    return { text: `Hộp việc của bạn có ${n} việc.${lines.length ? ` Thứ tự gợi ý: ${lines.join('; ')}.` : ''}`, ids: [tong.id, ...(lines.length ? [thuTu.id] : [])] }
  },
}

// plan: the raw steps of ketHoach; ran: what each step read ({ facts, failed? }). { text, trichDan } or null when a fact is missing.
export function vietTraLoi(plan, ran) {
  if (!Array.isArray(plan) || !Array.isArray(ran) || !plan.length || plan.length !== ran.length || ran.some((r) => !r || r.failed)) return null
  const parts = plan.map((s, i) => SAY[s?.cong_cu]?.(s, ran[i].facts ?? []) ?? null)
  if (parts.some((p) => !p)) return null
  return { text: parts.map((p) => p.text).join(' '), trichDan: [...new Set(parts.flatMap((p) => p.ids))] }
}

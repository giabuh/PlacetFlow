// SPDX-License-Identifier: Apache-2.0
// The fast path of Hỏi đáp: a common question is read in code into the same raw steps the model would plan, and answered from
// the facts alone, so a small local model, or none, still answers it right. Anything not plainly one of these shapes gives null,
// and the model path stays as it was. Pure.
import { foldName } from './concepts.js'
import { dong } from './format.js'

// Words such a question may hold besides catalog names, periods and the phrases below; any other word sends it to the model.
const WORDS = new Set(('co bi la gi cac nhung cua phong minh toi gui chi tieu tien tong cho ve nao nhieu nhat it cao voi va hoac hon '
  + 'trong con dung thuong hay khien da duoc phai hien nay mot duyet dang may so ban tat ca khoan thi roi toan vi het can khong').split(' '))
const PHRASES = ['vi sao', 'tai sao', 'ly do', 'nguyen nhan', 'nha cung cap', 'loai chi', 'quy trinh', 'don vi', 'bo phan', 'ngan sach',
  'han muc', 'dinh muc', 'de nghi', 'ho so', 'tu choi', 'bo sung', 'tra lai', 'bao nhieu', 'so sanh', 'cong ty', 'to chuc', 'pho bien',
  'con lai', 'tong cong', 'sap het', 'gan het', 'sap can', 'gan can', 'sap vuot', 'gan vuot', 'som nhat', 'truoc cuoi nam'].map((p) => p.split(' '))
// Allowed only in a question about the waiting tasks.
const VIEC = new Set(['viec', 'hop', 'nen', 'xem', 'truoc', 'nhanh', 'vuot'])
const STATUS = { 'tu-choi': ['tu choi'], 'bo-sung': ['bo sung'], 'dang-cho': ['dang cho', 'cho duyet'], 'da-duyet': ['da duyet', 'duoc duyet'] }
const GROUP = { loai_chi: ['loai chi nao'], quy_trinh: ['quy trinh nao'], nha_cung_cap: ['nha cung cap nao'],
  don_vi: ['phong nao', 'don vi nao', 'bo phan nao', 'ban nao'], thang: ['thang nao'], quy: ['quy nao'], nam: ['nam nao'] }
const SPENT = ['da chi', 'chi tieu', 'tieu bao nhieu', 'chi bao nhieu', 'da tieu', 'chi nhieu', 'tieu nhieu']
const YEAR = /^20\d\d$/

// Marks every free occurrence of seq in toks as used; where each starts.
function eat(toks, used, seq) {
  const at = []
  for (let i = 0; i + seq.length <= toks.length; i++) {
    if (!seq.every((w, j) => !used[i + j] && toks[i + j] === w)) continue
    seq.forEach((_, j) => { used[i + j] = true })
    at.push(i)
  }
  return at
}

// The unit, process and category the question names (longest name first), or null when one list is named twice.
function namesIn(toks, used, cat, spans = {}) {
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
    const at = eat(toks, used, c.seq)
    if (!at.length) continue
    if (found[c.field] && found[c.field] !== c.code) return null
    found[c.field] = c.code
    ;(spans[c.field] ??= []).push(...at.map((i) => [i, c.seq.length]))
  }
  return found
}

// The periods named, as { nam } or { thoi_gian }; null for a period read from today ("tháng này") or years that disagree.
function periodsIn(toks, used, yearNow, spans = []) {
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
      spans.push([i, 2 + k])
      for (let j = i; j < i + 2 + k; j++) used[j] = true
      i += 1 + k
      continue
    }
    if (['quy', 'thang', 'nam'].includes(w) && toks[i + 1] === 'nao') { used[i] = true; continue }
    if (w === 'quy' && toks[i + 1] === 'trinh') continue
    const [y, k] = yearAt(i)
    if (k) {
      years.push(y)
      spans.push([i, k])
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

const fold = (w) => w.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase()
// The folded words with where each stands in the text, so a follow-up can swap a name or a period in place.
const wordsOf = (text) => [...String(text ?? '').matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({ w: fold(m[0]), at: m.index, end: m.index + m[0].length }))

// The names and periods of a text, the words they took, and where they stand; null when they cannot be read plainly.
function read(text, cat, yearNow) {
  const words = wordsOf(text)
  const toks = words.map((x) => x.w)
  if (!toks.length || toks.length > 30 || !cat?.lists) return null
  const used = toks.map(() => false)
  const nameSpans = {}
  const periodSpans = []
  const names = namesIn(toks, used, cat, nameSpans)
  const periods = names && periodsIn(toks, used, yearNow, periodSpans)
  if (!periods) return null
  const t = ` ${toks.join(' ')} `
  return { words, toks, used, names, periods, nameSpans, periodSpans, has: (...ps) => ps.some((p) => t.includes(` ${p} `)) }
}

// question → { buoc: raw plan steps (validated later by stepOf, like the model's) } | { hoiLai: the list to ask back } | null.
// roles: the asker's; "phòng mình" is the one unit whose head role they hold.
function ke(question, cat, { yearNow, coViecCho = false, roles = [] } = {}) {
  const r = read(question, cat, yearNow)
  if (!r) return null
  const { toks, used, names, periods, has } = r
  for (const p of PHRASES) eat(toks, used, p)
  const rest = toks.filter((w, i) => !used[i] && !WORDS.has(w))

  if (has('hop viec') || (has('viec') && has('nen duyet', 'nen xem', 'duyet truoc', 'xem truoc', 'vuot', 'duyet nhanh', 'dang cho', 'cho duyet'))) {
    return coViecCho && rest.every((w) => VIEC.has(w)) ? { buoc: [{ cong_cu: 'viec_cho' }] } : null
  }
  if (rest.length) return null

  const statuses = Object.keys(STATUS).filter((k) => has(...STATUS[k]))
  const groups = Object.keys(GROUP).filter((k) => has(...GROUP[k]))
  const group = groups.length > 1 ? null : groups.length ? groups[0] : has('nao', 'nhat') ? null : undefined
  const heads = [...cat.lists.don_vi.values()].filter((e) => e.head && roles.includes(e.head))
  // "Phòng mình" is the unit the asker heads, when it is one and no other unit is named: then it reads as that unit named.
  const own = has('minh', 'toi') && !names.don_vi && heads.length === 1 ? heads[0].filter : null
  const mine = has('minh', 'toi') && !own
  // Otherwise it is the asker's unit only when they see one; never with another unit named.
  const unitOk = !mine || (!names.don_vi && cat.lists.don_vi.size === 1)
  const filters = { ...names, ...(own && { don_vi: own }) }
  const budget = has('ngan sach', 'han muc', 'dinh muc')
  const spent = has(...SPENT) || (has('tong tien') && has('da duyet'))

  if (has('vi sao', 'tai sao', 'ly do', 'nguyen nhan')) {
    if (!has('tra lai', 'tu choi', 'bo sung') || groups.length || !unitOk || periods.length > 1 || budget || spent) return null
    const st = statuses.filter((s) => s === 'tu-choi' || s === 'bo-sung')
    const trangThai = st.length === 1 && !has('tra lai') ? st[0] : undefined
    // "Vì sao hay bị trả lại?" names nothing: ask back which process, when there is a choice.
    if (!trangThai && !Object.keys(names).length && !mine) return cat.lists.quy_trinh?.size > 1 ? { hoiLai: 'quy_trinh' } : null
    return { buoc: [{ cong_cu: 'ly_do', ...filters, ...(trangThai && { trang_thai: trangThai }), ...periods[0] }] }
  }
  if (budget && !spent && !has('de nghi', 'ho so')) {
    if (has('sap het', 'gan het', 'sap can', 'gan can', 'sap vuot', 'gan vuot')
      || (has('het', 'can') && has('som nhat', 'truoc cuoi nam'))) {
      if (mine || group !== 'don_vi' || statuses.length || Object.keys(filters).length) return null
      if (periods.length > 1 || periods[0]?.thoi_gian || (periods[0]?.nam && periods[0].nam !== yearNow)) return null
      return { buoc: [{ cong_cu: 'ngan_sach', sap_het: true, nam: periods[0]?.nam ?? yearNow }] }
    }
    if (!has('con', 'bao nhieu', 'da dung') || mine || group !== undefined || statuses.length || filters.quy_trinh || filters.loai_chi) return null
    if (periods.length > 1 || periods[0]?.thoi_gian) return null
    if (!filters.don_vi && cat.lists.don_vi.size > 1) return { hoiLai: 'don_vi' }
    return { buoc: [{ cong_cu: 'ngan_sach', ...(filters.don_vi && { don_vi: filters.don_vi }), ...periods[0] }] }
  }
  if (budget || has('viec', 'tra lai')) return null
  const twoOk = periods.length < 2 || (periods.length === 2 && has('so sanh', 'voi', 'va'))
  if (spent) {
    if (statuses.some((s) => s !== 'da-duyet') || group === null || !unitOk || !twoOk || (periods.length === 2 && group)) return null
    const base = { cong_cu: 'tong_hop', trang_thai: 'da-duyet', ...filters, ...(group && { nhom_theo: group }) }
    return { buoc: periods.length ? periods.map((p) => ({ ...base, ...p })) : [base] }
  }
  if (has('bao nhieu de nghi', 'bao nhieu ho so', 'may de nghi', 'so de nghi')) {
    if (statuses.length > 1 || group !== undefined || !unitOk || !twoOk) return null
    const base = { cong_cu: 'tong_hop', ...filters, ...(statuses[0] && { trang_thai: statuses[0] }) }
    return { buoc: periods.length ? periods.map((p) => ({ ...base, ...p })) : [base] }
  }
  return null
}

// question → raw plan steps, or null.
export const ketHoach = (question, cat, opts) => ke(question, cat, opts)?.buoc ?? null

const WORD = { don_vi: 'đơn vị', quy_trinh: 'quy trình', loai_chi: 'loại chi', nam: 'năm' }
const ASK = { don_vi: 'Anh/chị hỏi đơn vị nào?', quy_trinh: 'Anh/chị hỏi quy trình nào?' }
// What may stand around the names in a follow-up such as "Thế còn năm 2026?" or "Phòng Kinh doanh thì sao?".
const FILLER = new Set('con the thi sao vay nhi a oi nhe va cua phong don vi quy trinh ben'.split(' '))
const periodText = (p) => (p.nam ? `năm ${p.nam}` : p.thoi_gian.includes('Q') ? `quý ${p.thoi_gian.slice(6)} năm ${p.thoi_gian.slice(0, 4)}`
  : `tháng ${Number(p.thoi_gian.slice(5))} năm ${p.thoi_gian.slice(0, 4)}`)

// The names and the one period of a message that holds nothing else, as plan fields; null otherwise.
function onlyNames(question, cat, yearNow) {
  const r = read(question, cat, yearNow)
  if (!r || r.periods.length > 1 || r.toks.some((w, i) => !r.used[i] && !FILLER.has(w))) return null
  const doi = { ...r.names, ...r.periods[0] }
  return Object.keys(doi).length ? doi : null
}

// The previous question's plan with the new names and period in place, and that question rewritten with them.
function followUp(truoc, doi, cat, opts) {
  const r = read(truoc.cau, cat, opts.yearNow)
  const base = ketHoach(truoc.cau, cat, opts)
  if (!r || !base || base.some((s) => s.cong_cu === 'viec_cho' || s.sap_het)) return null
  const ky = Boolean(doi.nam || doi.thoi_gian)
  // Two periods compared, or a budget asked by quarter, or by process: not one plain swap.
  if (ky && base.length > 1) return null
  if (base[0].cong_cu === 'ngan_sach' && (doi.thoi_gian || doi.quy_trinh || doi.loai_chi)) return null
  const buoc = base.map(({ nam, thoi_gian, ...s }) => ({ ...s, ...(ky ? {} : { ...(nam && { nam }), ...(thoi_gian && { thoi_gian }) }), ...doi }))
  const swaps = []
  const what = []
  for (const f of ['don_vi', 'quy_trinh', 'loai_chi']) {
    if (!doi[f]) continue
    const name = cat.lists[f].get(doi[f]).name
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
  for (const { span: [[i, len]], text, keepCase } of swaps.sort((a, b) => b.span[0][0] - a.span[0][0])) {
    const from = r.words[i].at
    const to = r.words[i + len - 1].end
    const up = !keepCase && /\p{Lu}/u.test(cau[from])
    cau = cau.slice(0, from) + (up ? text.charAt(0).toUpperCase() + text.slice(1) : text) + cau.slice(to)
  }
  return { buoc, hieuLa: cau }
}

// The fast reading of a message, the previous turn considered: { buoc, hieuLa? } | { hoiLai: { cau, can } } | null (the model reads it).
export function hieuNhanh(question, cat, { yearNow, coViecCho = false, truoc = null, roles = [] } = {}) {
  const opts = { yearNow, coViecCho, roles }
  const own = ke(question, cat, opts)
  if (own?.buoc) return own
  if (typeof truoc?.cau === 'string' && truoc.cau.trim()) {
    const doi = onlyNames(question, cat, yearNow)
    const can = truoc.hoiLai?.can
    // The answer to the question asked back, said the way a tapped choice says it.
    if (doi?.[can] && Object.keys(doi).length === 1) {
      const value = can === 'nam' ? doi.nam : cat.lists[can].get(doi[can]).name
      const cau = `${truoc.cau} (${WORD[can]}: ${value})`
      const buoc = ketHoach(cau, cat, opts)
      if (buoc) return { buoc, hieuLa: cau }
    }
    const next = doi && followUp(truoc, doi, cat, opts)
    if (next) return next
  }
  // One question asked back per chain.
  return own?.hoiLai && !truoc?.hoiLai ? { hoiLai: { cau: ASK[own.hoiLai], can: own.hoiLai } } : null
}

// Topics the spending data never holds; a word that could name a request (a person, an item) is not here.
const NGOAI = ['doanh thu', 'loi nhuan', 'gia vang', 'thoi tiet', 'chung khoan', 'gia co phieu']
export function ngoaiDuLieu(question) {
  const t = ` ${wordsOf(question).map((x) => x.w).join(' ')} `
  return NGOAI.some((p) => t.includes(` ${p} `)) || / ty gia (?!tri )/.test(t)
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
      const describe = (f) => ({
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
    const topRows = rows.slice(0, 3)
    const parts = [['hạn mức', 'Hạn mức'], ['đã duyệt', 'Đã duyệt'], ['đang chờ', 'Đang chờ'], ['còn lại', 'Còn lại']]
    const lines = topRows.map((f) => `${f.ten}: ${parts.filter(([, k]) => valueOf(f, k) !== null).map(([w, k]) => `${w} ${valueOf(f, k)}`).join(', ')}.`)
    return { text: lines.length > 1 ? dong(lines).slice(1) : lines.join(''),
      ids: topRows.map((f) => f.id) }
  },
  ly_do(step, facts) {
    const all = facts.find((f) => f.kind === 'LyDo' && f.ten === 'Tất cả')
    const n = valueOf(all, 'Số đề nghị có ghi lý do')
    if (n === null) return null
    const top = facts.filter((f) => f.kind === 'LyDo' && f !== all && f.ten && valueOf(f, 'Số đề nghị') !== null).slice(0, 3)
    const scope = valueOf(all, 'Phạm vi')
    const head = `${scope ? cap(scope) : 'Mọi đề nghị bạn được xem'}: ${n} đề nghị có ghi lý do.`
    if (!top.length) return { text: head, ids: [all.id] }
    return { text: `${head} Hay gặp nhất:${dong(top.map((f) => `${f.ten} (${valueOf(f, 'Số đề nghị')} đề nghị)`))}`, ids: [all.id, ...top.map((f) => f.id)] }
  },
  viec_cho(step, facts) {
    const tong = facts.find((f) => f.id === 'viec-cho:tong')
    const thuTu = facts.find((f) => f.id === 'viec-cho:thu-tu')
    const n = valueOf(tong, 'Số việc')
    if (n === null || !thuTu) return null
    const lines = thuTu.chiTiet.slice(0, 3)
    // The lines are numbered already (viec-cho.js): one per line, no bullet.
    return { text: `Hộp việc của bạn có ${n} việc.${lines.length ? ` Thứ tự gợi ý:${dong(lines, '')}` : ''}`, ids: [tong.id, ...(lines.length ? [thuTu.id] : [])] }
  },
}

// plan: the raw steps of ketHoach; ran: what each step read ({ facts, failed? }). { text, trichDan } or null when a fact is missing.
export function vietTraLoi(plan, ran) {
  if (!Array.isArray(plan) || !Array.isArray(ran) || !plan.length || plan.length !== ran.length || ran.some((r) => !r || r.failed)) return null
  const parts = plan.map((s, i) => SAY[s?.cong_cu]?.(s, ran[i].facts ?? []) ?? null)
  if (parts.some((p) => !p)) return null
  return { text: parts.map((p) => p.text).join(' '), trichDan: [...new Set(parts.flatMap((p) => p.ids))] }
}

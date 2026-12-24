// SPDX-License-Identifier: Apache-2.0
// The assistant's preparers (spec .ke-hoach/2026-11-12-tro-ly-lam-giup-thiet-ke.md §3): each lays out one action for the person to
// read and confirm — the rows it would act on with why, the rows it left out with why, and the existing route the confirmation
// calls. They read through the app's own routes as the asker (get/post carry the asker's authorization), so they see what the
// screen shows under the asker's rights. Nothing here approves, sends or hands over: the person's confirmation does, through
// routes that check everything again.
import type { BanTinNhacXemResponse } from '../ekg/types.ts'
import { isSystemProcess } from '../workflow/system.ts'
import { vnd, LEVEL_LABEL, dong } from '../ekg/format.ts'
import { verdictLabel } from '../requests/verdict.ts'
import { fold } from './so-tien.ts'
import { docViecCho, reviewStatusOf, danhGiaDuyetNhanh } from './viec-cho.ts'
import type { AppPoster, AppReader, BulletinItem, BulletinResponseLike, ChuanBiBoQua, ChuanBiResult, ImpactData, MoneyRange, QuyetDinhSoan, TaskDetail, TaskSummary } from './types.ts'

const SHOWN = 20
const READ = 40
const LEFT_OUT = 10
const HIGH = new Set(['cao', 'nghiem-trong'])

const words = (v: unknown): string => ` ${fold(v).replace(/[^a-z0-9]+/g, ' ').trim()} `
// The one process the sentence names: its name without "Đề nghị", every word present. None or several: no filter.
function namedProcess(text: string, names: Array<string | undefined>): string | null {
  const w = words(text)
  const hits = [...new Set(names)].filter(Boolean).filter((n) => {
    const own = words(n).replace(/ de nghi /, ' ').trim()
    return own && w.includes(` ${own} `)
  }) as string[]
  return hits.length === 1 ? hits[0] : null
}
const rangeWords = ({ duoi, tren }: MoneyRange = {}): string => (duoi && tren ? ` từ ${vnd(tren)} đến ${vnd(duoi)}` : duoi ? ` dưới ${vnd(duoi)}` : tren ? ` trên ${vnd(tren)}` : '')
const inRange = (n: number, { duoi, tren }: MoneyRange = {}): boolean => (!duoi || n <= duoi) && (!tren || n >= tren)

type OverdueFacts = { count: number; process: string; step: string; days: number }
type OverdueItem = BulletinItem & { facts: OverdueFacts }
type HandOverData = { viec: Array<{ id: string; tieuDe: string; soNgay: number }>; goiY?: Array<{ username: string; ten: string; ly: string; daGui: string[] }> }

export function createChuanBi({ get, post, now = Date.now }: { get: AppReader; post: AppPoster; now?: () => number }) {
  // ① A quick approval of the valid requests the sentence names. The same conditions as POST /api/tasks/batch (valid, rated, not
  // high), plus within budget; the batch route checks them again when the person confirms.
  // ids / processKey (the chat door) narrow the tasks first; every check below then runs on those only.
  async function duyetNhanh({ text, tien = {}, ids, processKey }: { text: string; tien?: MoneyRange; ids?: string[]; processKey?: string }): Promise<ChuanBiResult> {
    const tasks = await get('/api/tasks') as TaskSummary[] | null
    if (!Array.isArray(tasks)) throw new Error('the task list could not be read')
    const own = tasks.filter((t) => !isSystemProcess(t.processKey) && (!ids || ids.includes(t.id)) && (!processKey || t.processKey === processKey))
    const process = namedProcess(text, own.map((t) => t.process))
    const asked = own.filter((t) => !process || t.process === process).slice(0, READ)
    // Reuse precomputed `review` (from GET /api/tasks via isReview(form)) or inline `form`; only read /api/tasks/:id
    // for candidates lacking form/review data, and skip /impact for non-review/unconfirmed tasks.
    const reviews = await Promise.all(asked.map(async (t) => {
      const known = await reviewStatusOf(t, get, { readDetail: false })
      if (known !== null) return known
      const maybeEligible = !t.impactFailed && t.aiVerdict === 'hop-le' && !HIGH.has(t.impactLevel!)
      return maybeEligible ? reviewStatusOf(t, get, { readDetail: true }) : null
    }))
    const impacts = await Promise.all(asked.map((t, i) => (reviews[i] === true && !t.impactFailed
      ? Promise.resolve(get(`/api/tasks/${encodeURIComponent(t.id)}/impact?gon=1`)).catch(() => null)
      : null))) as Array<ImpactData | null>
    const ranged = Boolean(tien.duoi || tien.tren)
    const muc: Array<{ id: string; dong: string; amount: number | null; chon: boolean; href: string; lyDo: string }> = []
    const boQua: ChuanBiBoQua[] = []
    asked.forEach((t, i) => {
      const review = reviews[i]
      const b = impacts[i]?.budget
      const amount = Number.isFinite(b?.amount) ? b!.amount : null
      const dong = [t.title ?? t.name, t.initiator, amount !== null && vnd(amount)].filter(Boolean).join(' · ')
      const leave = (lyDo: string) => boQua.push({ id: t.id, dong, lyDo })
      const dg = danhGiaDuyetNhanh(t, { review, budget: b })
      if (review === false) {
        if (!ranged) leave(dg.lyDo!)
        return
      }
      if (t.ownRequest) return leave('Hồ sơ do bạn gửi')
      if (review === null || t.impactFailed) return leave(dg.lyDo!)
      // A range asked for: a request outside it, or of unknown amount, was not named, so it is not listed at all.
      if (ranged && (amount === null || !inRange(amount, tien))) return
      if (!dg.ok) return leave(dg.lyDo)
      // A rated process (it has a level) has a budget; one the graph does not rate has none and is not "failed".
      if (!impacts[i] && t.impactLevel) return leave('Chưa đọc được ngân sách, hãy xem riêng')
      const levelPart = t.impactLevel ? `, tác động ${(LEVEL_LABEL as Record<string, string>)[t.impactLevel] ?? t.impactLevel}` : ''
      const budgetPart = Number.isFinite(b?.remaining) ? `, còn ${vnd(b!.remaining)} sau khoản này` : ''
      muc.push({ id: t.id, dong, amount, chon: true, href: `#/viec/${t.id}`,
        lyDo: `${verdictLabel(t.aiVerdict, t.aiBy)}${levelPart}${budgetPart}` })
    })
    const scope = `${rangeWords(tien)}${process ? ` của quy trình "${process}"` : ''}`
    if (!muc.length && boQua.length) {
      // Saying why beats "nothing": the reviewer sees which ones wait for them and for what.
      const why = boQua.slice(0, 3).map((b) => `${b.dong} (${b.lyDo.replace(/, hãy xem riêng$/, '')})`)
      if (boQua.length > 3) why.push(`… và ${boQua.length - 3} hồ sơ khác`)
      return { khongCo: `Chưa có hồ sơ nào${scope} duyệt nhanh được. ${boQua.length} hồ sơ cần bạn xem riêng:${dong(why)}`, boQua: boQua.slice(0, LEFT_OUT), boQuaTong: boQua.length }
    }
    if (!muc.length) return { khongCo: `Không có hồ sơ hợp lệ${scope} duyệt nhanh được trong Việc cần làm của bạn.` }
    // soTien lets the card recount the total when the person unticks a row.
    const shown = muc.slice(0, SHOWN).map(({ amount, ...m }) => ({ ...m, ...(amount !== null && { soTien: amount }) }))
    const tong = muc.slice(0, SHOWN).reduce((s, m) => s + (m.amount ?? 0), 0)
    const more = muc.length - shown.length
    return {
      viec: 'duyet-nhanh',
      tieuDe: `Duyệt nhanh ${shown.length} hồ sơ hợp lệ${scope}${more ? ` (còn ${more} hồ sơ, nói lại để duyệt tiếp)` : ''}`,
      muc: shown,
      boQua: boQua.slice(0, LEFT_OUT),
      boQuaTong: boQua.length,
      tong,
      xacNhan: { nhan: `Duyệt ${shown.length} hồ sơ (tổng ${vnd(tong)})`, cach: 'mot-lan', url: '/api/tasks/batch', truongId: 'ids', body: { values: { decision: 'duyet' } } },
    }
  }

  // ② A return or refusal of the open task, in the reviewer's direction. A return is drafted by the clarification route with the
  // reviewer's words as its direction; a refusal is the reviewer's own words. The card only fills the decision form: the reviewer
  // still sends it.
  async function soanYKien({ taskId, quyetDinh, lyDo }: { taskId: string; quyetDinh: QuyetDinhSoan; lyDo: string }): Promise<ChuanBiResult> {
    if (!lyDo) return { khongCo: 'Bạn muốn trả lại vì lý do gì? Ví dụ: "trả lại, thiếu báo giá".' }
    // The step's own choices: a card never fills a decision the form does not offer.
    const detail = await get(`/api/tasks/${encodeURIComponent(taskId)}`) as TaskDetail | null
    if (!detail) throw new Error('the task could not be read')
    const options = detail.form?.find((p) => p.id === 'decision' && p.writable !== false)?.enumValues ?? []
    if (!options.some((o) => o.id === quyetDinh)) {
      return { khongCo: `Bước này không có lựa chọn "${quyetDinh === 'tu-choi' ? 'Từ chối' : 'Trả lại để bổ sung'}" để trợ lý soạn sẵn.` }
    }
    let comment: string | null = null
    if (quyetDinh === 'bo-sung') {
      comment = await Promise.resolve(post(`/api/tasks/${encodeURIComponent(taskId)}/clarification`, { huong: lyDo }) as Promise<{ comment?: unknown } | null>)
        .then((r) => (typeof r?.comment === 'string' && r.comment.trim() ? r.comment.trim() : null)).catch(() => null)
    }
    const mau = comment === null
    if (mau) comment = `${quyetDinh === 'tu-choi' ? 'Từ chối' : 'Đề nghị bổ sung'}: ${lyDo}.`
    return {
      viec: 'soan-y-kien',
      tieuDe: quyetDinh === 'tu-choi' ? 'Soạn sẵn ý kiến từ chối hồ sơ này' : 'Soạn sẵn yêu cầu bổ sung cho hồ sơ này',
      muc: [{ id: taskId, dong: quyetDinh === 'tu-choi' ? 'Từ chối' : 'Yêu cầu bổ sung', lyDo: comment!, chon: true }],
      boQua: [],
      xacNhan: { nhan: 'Điền vào ô quyết định', cach: 'dien', dien: { decision: quyetDinh, comment } as { decision: QuyetDinhSoan; comment: string } },
      ...(mau && { mau: true }),
    }
  }

  // ③ The inbox in the order code computes (look closely, then the longest waiting, then quick ones). The confirmation only
  // sorts the list on the screen.
  async function xepViec(): Promise<ChuanBiResult> {
    const r = await docViecCho(get, { now })
    if (!r) throw new Error('the task list could not be read')
    if (!r.thuTu.length) return { khongCo: 'Bạn không có việc nào đang chờ.' }
    return {
      viec: 'xep-viec',
      tieuDe: `Thứ tự gợi ý cho ${r.thuTu.length} việc đang chờ bạn`,
      muc: r.thuTu.map((v, i) => ({ id: v.id, dong: `${i + 1}. ${v.title}`, lyDo: v.lyDo, chon: true, href: `#/viec/${v.id}` })),
      boQua: [],
      xacNhan: { nhan: 'Sắp danh sách việc theo thứ tự này', cach: 'sap-xep', sapXep: r.thuTu.map((v) => v.id) },
      ...(r.thuTu.some((v) => v.nhom === 'nhanh') && { phu: { nhan: 'Duyệt nhanh nhóm này', cau: 'duyệt giúp các hồ sơ hợp lệ' } }),
    }
  }

  // The overdue steps of the asker's own bulletin (read without its AI summary), narrowed to the process the sentence names.
  async function stuck(text: string): Promise<OverdueItem[]> {
    const b = await get('/api/ban-tin?gon=1') as BulletinResponseLike | null
    if (!b) throw new Error('the bulletin could not be read')
    const items = (b.items ?? []).filter((i) => i.code === 'overdue') as OverdueItem[]
    const process = namedProcess(text, items.map((i) => i.facts?.process))
    return items.filter((i) => !process || i.facts.process === process)
  }

  // ④a One reminder per stuck step, through the bulletin's own button (one message per person, item and day). Each says who would get it;
  // a step nobody can be reminded of now is not offered. Who gets it could not be read: the button says it when pressed.
  async function nhac({ text }: { text: string }): Promise<ChuanBiResult> {
    const items = await stuck(text)
    if (!items.length) return { khongCo: 'Không có hồ sơ nào đang kẹt quá hạn mà bạn theo dõi.' }
    const told = await Promise.all(items.map(async (i) => ({ i, who: await Promise.resolve(get(`/api/ban-tin/nhac?key=${encodeURIComponent(i.key)}`)).catch(() => null) as BanTinNhacXemResponse | null })))
    const open = told.filter(({ who }) => !who || who.nguoiNhan.length)
    if (!open.length) {
      const had = [...new Set(told.flatMap(({ who }) => who!.daNhac.map((p) => p.ten)))]
      return { khongCo: had.length ? `Hôm nay ${had.join(', ')} đã được nhắc rồi. Ngày mai bạn nhắc lại được.` : 'Các hồ sơ quá hạn này không chờ ai khác ngoài bạn hoặc người đã gửi, nên không có ai để nhắc.' }
    }
    return {
      viec: 'nhac',
      tieuDe: `Nhắc người đang giữ ${open.length} bước bị kẹt`,
      muc: open.map(({ i, who }) => ({ id: i.key, dong: `${i.facts.count} hồ sơ "${i.facts.process}" · bước "${i.facts.step}" · ${i.facts.days} ngày`,
        lyDo: who ? `${who.nguoiNhan.map((p) => p.ten).join(', ')} sẽ thấy lời nhắc trên việc của họ` : 'Lời nhắc hiện trên việc của người đang giữ bước này', chon: true, body: { key: i.key } })),
      boQua: [],
      xacNhan: { nhan: 'Gửi nhắc', cach: 'tung-dong', url: '/api/ban-tin/nhac' },
    }
  }

  // ④b A hand-over of one stuck step to a person the bulletin suggests (leaders only, as the route says). The step the sentence
  // names, else the longest waiting; the person matched by name among the suggestions, else asked for.
  async function giaoTam({ text, nguoi, lyDo }: { text: string; nguoi: string; lyDo: string }): Promise<ChuanBiResult> {
    const items = await stuck(text)
    if (!items.length) return { khongCo: 'Không có hồ sơ nào đang kẹt quá hạn để giao tạm.' }
    const item = [...items].sort((a, b) => b.facts.days - a.facts.days)[0]
    const h = await get(`/api/ban-tin/giao-tam?key=${encodeURIComponent(item.key)}`) as HandOverData | null
    if (!h) return { khongCo: 'Chỉ Ban Giám đốc được giao tạm hồ sơ.' }
    const goiY = h.goiY ?? []
    const hits = nguoi ? goiY.filter((p) => words(p.ten).includes(words(nguoi)) || p.username === nguoi) : []
    if (hits.length !== 1) {
      const names = (hits.length ? hits : goiY).slice(0, 5).map((p) => p.ten)
      return { khongCo: names.length ? `Bạn muốn giao cho ai: ${names.join(', ')}?` : 'Không có ai phù hợp để giao tạm bước này.' }
    }
    const to = hits[0]
    // What this person sent themself is not theirs to decide.
    const viec = h.viec.filter((v) => !to.daGui.includes(v.id))
    return {
      viec: 'giao-tam',
      tieuDe: `Giao tạm ${viec.length} hồ sơ "${item.facts.process}" cho ${to.ten} (${to.ly})`,
      muc: viec.map((v) => ({ id: v.id, dong: `${v.tieuDe} · chờ ${v.soNgay} ngày`, lyDo: `${to.ten} được thêm vào người xử lý hồ sơ này`, chon: true, href: `#/viec/${v.id}` })),
      boQua: [],
      xacNhan: { nhan: `Giao tạm cho ${to.ten}`, cach: 'mot-lan', url: '/api/ban-tin/giao-tam', truongId: 'viec',
        body: { key: item.key, username: to.username, viec: [], lyDo }, canLyDo: !lyDo },
    }
  }

  return { duyetNhanh, soanYKien, xepViec, nhac, giaoTam }
}

// SPDX-License-Identifier: Apache-2.0
// The MCP tools that prepare or change something: a prepare tool lays out what will be done and a one-time code, xac_nhan
// does it only after the person has said yes. routes.ts takes the list from here.
import { randomUUID } from 'node:crypto'
import { typed, quoted, refused, idOf, MAX_TEXT, REVIEWER } from '../van-ban.ts'
import { createChuanBi } from '../../tro-ly/chuan-bi.ts'
import { isSystemProcess } from '../../workflow/system.ts'
import { vnd } from '../../ekg/format.ts'
import * as che from '../che.ts'
import { nhacChay } from './nhac.ts'
import type { ChuanBiResult } from '../../tro-ly/types.ts'
import { BAD_DAY, isDay } from '../../workflow/day.ts'
import { readWhole } from '../../workflow/number.ts'
import type { BoSungCard, ChatCard, DuyetCard, ErrorBody, GuiCard, MaskOptions, McpTool, PreflightReply, ProcessCatalogItem, RequestCreateReply, TaskBatchReply, TaskDetailReply, TaskFormField, TaskRow, ToolCtx, ToolResponse, ToolResult, TraLaiCard } from '../types.ts'

type DuyetNhanhResult = ChuanBiResult

// A value the server read, masked for the chat (kind D becomes empty); a value from the tool's own input is never masked.
const sv = (v: unknown, key = 'text', label: unknown = key, opts?: MaskOptions): string => che.value(key, label, v, opts) as string ?? ''

const TTL = 'dùng một lần, trong 5 phút'
const BAD_CODE = 'Mã không hợp lệ, đã dùng hoặc đã hết hạn. Hãy chuẩn bị lại.'
const msg = (r: ToolResponse, fallback: string): string => sv((r.body as ErrorBody | null)?.message) || refused(r.status) || fallback
const GONE = 'không còn chờ bạn duyệt'
const HIGH = new Set(['cao', 'nghiem-trong'])
const NO_DUYET = 'Duyệt chỉ làm được qua chuan_bi_duyet.'
// An exchanged token carries no fresh passkey, so a passkey step is decided on the web (the server stays the real guard).
export const needsPasskey = (task: { needsPasskey?: boolean } | null | undefined): boolean => task?.needsPasskey === true
export const PASSKEY = (web: string): string => `Bước này cần xác nhận bằng vân tay hoặc khuôn mặt, hãy duyệt trên web: ${web}`
// Photo, signature, location and scan values come from the person's device, never from the chat.
const DEVICE = new Set(['photo', 'signature', 'location', 'scan'])
export const isDevice = (f: { type?: string; device?: string } | null | undefined): boolean => DEVICE.has(f?.type as string) || DEVICE.has(f?.device as string)
// A line that could pass for the real code line must never come from a person's text.
const looksLikeCode = (s: string): boolean => /^[\s\p{Cf}*_>#\-\u3164\u2800]*Mã xác nhận/imu.test(s.normalize('NFC'))
// A value short and plain enough for one line between « ».
const oneLine = (s: string): boolean => /^[^\n\r«»\s]([^\n\r«»]*[^\n\r«»\s])?$/.test(s) && s.length <= 200 && !/\s{2,}/.test(s)

const chuanBiGui: McpTool<{ quyTrinhId: string; giaTri: Record<string, string | number | boolean> }> = {
  name: 'chuan_bi_gui', title: 'Chuẩn bị một đề nghị', kind: 'prepare', for: 'anyone', routes: [['GET', '/api/processes'], ['POST', '/api/agent/preflight']],
  description: 'Chuẩn bị gửi một đề nghị: kiểm tra các giá trị và trả về thẻ để người dùng xem cùng mã xác nhận. Chưa gửi gì cho đến khi gọi xac_nhan. Dùng danh_muc_de_nghi để biết mã loại đề nghị và mã trường.',
  input: { type: 'object', properties: {
    quyTrinhId: { type: 'string', description: 'Mã loại đề nghị (id trong danh_muc_de_nghi)' },
    giaTri: { type: 'object', description: 'Giá trị từng trường: khóa là mã trường, giá trị là chuỗi hoặc số', additionalProperties: { type: ['string', 'number'] } },
  }, required: ['quyTrinhId', 'giaTri'], additionalProperties: false },
  async run({ quyTrinhId, giaTri }, c) {
    const name = (id: string): string => (p?.fields ?? []).find((f) => f.id === id)?.name ?? id
    const list = await c.get<ProcessCatalogItem[]>('/api/processes')
    if (list.status !== 200 || !Array.isArray(list.body)) return { text: msg(list, 'Không đọc được danh mục.'), isError: true }
    const p = list.body.find((x) => x.id === quyTrinhId)
    const log = { cau: `chuan_bi_gui ${idOf(quyTrinhId)}` }
    if (!p) return { text: 'Không có đề nghị này trong danh mục của bạn', log: { ...log, ket: 'không có đề nghị' } }
    if ((p.fields ?? []).some((f) => (isFile(f) && f.required) || (isDevice(f) && (f.required || Object.hasOwn(giaTri ?? {}, f.id))))) {
      return { text: `${p.name} cần đính kèm tệp hoặc dữ liệu từ thiết bị (ảnh, chữ ký, vị trí, mã quét), việc này phải làm trên web: ${c.link(`quy-trinh/${p.key ?? p.id}`)}`, log: { ...log, ket: 'cần tệp' } }
    }
    const web = c.link(`quy-trinh/${p.key ?? p.id}`)
    const known = new Set((p.fields ?? []).map((f) => f.id))
    const unknown = Object.keys(giaTri ?? {}).filter((k) => !known.has(k))
    if (unknown.length) return { text: `Không có trường ${unknown.slice(0, 10).map((k) => typed(k, 60)).join(', ')} trong ${p.name}. Hãy xem danh_muc_de_nghi.`, log: { ...log, ket: 'trường lạ' } }
    const lines: string[] = []
    for (const [k, v] of Object.entries(giaTri)) {
      const label = name(k)
      if (!['string', 'number', 'boolean'].includes(typeof v)) return { text: `Giá trị trường ${typed(label, 60)} phải là chữ, số hoặc đúng/sai.`, log: { ...log, ket: 'giá trị sai kiểu' } }
      const s = String(che.value(k, label, v, { fromInput: true }))
      if (looksLikeCode(s)) return { text: `Giá trị trường ${typed(label, 60)} có một dòng trùng với dòng mã của hệ thống, hãy viết lại.`, log: { ...log, ket: 'giá trị lạ' } }
      if (s.length > 2000 || s.includes('\"\"\"')) return { text: `Giá trị trường ${typed(label, 60)} quá dài để xem lại trong trò chuyện, hãy gửi trên web: ${web}`, log: { ...log, ket: 'quá dài' } }
      lines.push(oneLine(s) ? `- ${label}: ${typed(s)}` : quoted(label, s))
    }
    const pre = await c.post<PreflightReply>('/api/agent/preflight', { processId: p.id, values: giaTri })
    if (pre.status !== 200) return { text: msg(pre, 'Chưa kiểm tra được đề nghị này.'), isError: true, log: { ...log, ket: 'không kiểm tra được' } }
    if (pre.body.missing?.length) return { text: `Còn thiếu: ${pre.body.missing.map((m) => m.name).join(', ')}. Hãy hỏi người dùng rồi chuẩn bị lại.`, log: { ...log, ket: 'thiếu trường' } }
    const reasons = pre.body.rule?.reasons ?? []
    const body = [`Sắp gửi: ${p.name}`, ...lines,
      ...(pre.body.review ? [`Kiểm tra trước: ${typed(sv(pre.body.review), 500)}`] : []),
      ...reasons.slice(0, 10).map((r) => `- ${typed(sv(r), 300)}`)].join('\n')
    if (body.length > MAX_TEXT - 200) return { text: `Đề nghị quá dài để xem lại trong trò chuyện, hãy gửi trên web: ${web}`, log: { ...log, ket: 'quá dài' } }
    const ma = c.the.dat(c.sub, { loai: 'gui', requestId: randomUUID(), processId: p.id, values: giaTri, ten: p.name })
    return { log: { ...log, ket: 'đã chuẩn bị' }, text: `${body}\nMã xác nhận: ${ma} (${TTL}).` }
  },
}

const UNCONFIRMED = new Set(['start-uncertain', 'start-pending'])
const gui = async (card: GuiCard, c: ToolCtx): Promise<ToolResult> => {
  const r = await c.post<RequestCreateReply>('/api/requests', { processId: card.processId, requestId: card.requestId, values: card.values })
  const log = { cau: `xac_nhan gui ${card.processId}`, ket: r.status === 200 ? 'đã gửi' : 'không gửi được' }
  if (r.status === 200) return { text: `Đã gửi ${card.ten}: ${typed(sv(r.body?.title, 'title'))}. Theo dõi tại ${c.link('de-nghi')}`, log }
  // It may have started. Confirming again asks about the same submission, where preparing it again would send a second one.
  if (UNCONFIRMED.has(r.body?.code ?? '')) return { text: `${msg(r, 'Chưa xác nhận được đề nghị đã gửi hay chưa.')}\nĐừng chuẩn bị lại. Để kiểm tra, gọi xac_nhan với mã mới.\nMã xác nhận: ${c.the.dat(c.sub, card)} (${TTL}).`, isError: true, log }
  return { text: msg(r, 'Chưa gửi được đề nghị này.'), isError: true, log }
}

// The row of one task in the asker's inbox (the list is capped, so a task may be missing), and why the chat may not decide it.
const rowOf = async (viec: string, c: ToolCtx): Promise<{ row?: TaskRow; r?: ToolResponse<TaskRow[]> }> => {
  const r = await c.get<TaskRow[]>('/api/tasks')
  return r.status === 200 && Array.isArray(r.body) ? { row: r.body.find((t) => t.id === viec) } : { r }
}
const rowsOf = async (c: ToolCtx): Promise<TaskRow[] | null> => { const r = await c.get<TaskRow[]>('/api/tasks'); return r.status === 200 && Array.isArray(r.body) ? r.body : null }
const SYSTEM = 'là xác nhận dữ liệu của phòng'
// A refusal that sends the person to the web (and, for a liên thông task, to its own prepare tool).
const toWeb = (no: string, web: string): string => `Hồ sơ này ${no}, hãy xử lý trên web${no === SYSTEM ? ' hoặc dùng chuan_bi_lien_thong' : ''}: ${web}`
// key: the process key from the task's own detail, for when the list row is missing.
const noDecision = (row: TaskRow | undefined, key?: string): string | null => isSystemProcess(row?.processKey ?? key) ? SYSTEM
  : !row ? 'không còn trong danh sách việc chờ của bạn'
  : row.ownRequest ? 'là hồ sơ do bạn gửi'
  : row.review === false ? 'không phải bước duyệt'
  : row.impactFailed ? 'chưa tính được mức tác động'
  : HIGH.has(row.impactLevel as string) ? 'có mức tác động cao'
  : null
const WORD: Record<string, string> = { 'bo-sung': 'trả lại để bổ sung', 'tu-choi': 'từ chối' }

const chuanBiDuyet: McpTool<{ viec?: string[]; quyTrinhKey?: string; duoi?: number; tren?: number }> = {
  name: 'chuan_bi_duyet', title: 'Chuẩn bị duyệt nhanh', kind: 'prepare', for: 'anyone', routes: [['GET', '/api/tasks'], ['GET', '/api/tasks/:id'], ['GET', '/api/tasks/:id/impact']],
  description: 'Chuẩn bị duyệt nhanh các hồ sơ hợp lệ, tác động không cao, còn trong ngân sách. Hồ sơ khác được liệt kê kèm lý do và đường dẫn web. Trả về thẻ để người dùng xem cùng mã xác nhận; chưa duyệt gì cho đến khi gọi xac_nhan.',
  input: { type: 'object', properties: {
    viec: { type: 'array', items: { type: 'string' }, maxItems: 40, description: 'Chỉ xét các mã việc này (tùy chọn)' },
    quyTrinhKey: { type: 'string', description: 'Chỉ xét quy trình có mã này (tùy chọn)' },
    duoi: { type: 'integer', minimum: 0, description: 'Chỉ xét hồ sơ có số tiền không quá giá trị này (VND)' },
    tren: { type: 'integer', minimum: 0, description: 'Chỉ xét hồ sơ có số tiền không thấp hơn giá trị này (VND)' },
  }, additionalProperties: false },
  async run({ viec, quyTrinhKey, duoi, tren } = {}, c) {
    const log = { cau: 'chuan_bi_duyet' }
    const h = await duyetNhanhOf(c).duyetNhanh({ text: '', tien: { duoi, tren }, ids: Array.isArray(viec) && viec.length ? viec : undefined, processKey: quyTrinhKey || undefined }).catch(() => null) as DuyetNhanhResult | null
    if (!h) return { text: 'Chưa đọc được danh sách việc chờ.', isError: true, log }
    // Every task left out is named with its web link; an id asked for that the quick approval skipped is named too.
    const seen = new Set([...(h.muc ?? []), ...(h.boQua ?? [])].map((x) => x.id))
    const rest = Array.isArray(viec) ? viec.filter((id) => !seen.has(id)).slice(0, 20) : []
    const list = rest.length ? await rowsOf(c) : null
    const ranged = Boolean(duoi || tren)
    const asked = rest.map((id) => {
      const row = list?.find((t) => t.id === id)
      const why = !list ? 'chưa đọc được danh sách việc, hãy xem trên web' : !row ? GONE : noDecision(row) ?? (ranged ? 'ngoài khoảng tiền đã nêu' : null)
      return why && `- ${typed(id, 100)}: ${why}${row ? `. ${c.link(`viec/${encodeURIComponent(id)}`)}` : ''}`
    }).filter(Boolean) as string[]
    const more = (h.boQuaTong ?? 0) - (h.boQua ?? []).length
    const left = [...(h.boQua ?? []).map((b) => `- ${typed(sv(b.dong), 300)}: ${sv(b.lyDo)}. ${c.link(`viec/${encodeURIComponent(b.id)}`)}`), ...asked,
      ...(more > 0 ? [`… còn ${more} hồ sơ khác cần xem riêng: ${c.link('viec')}`] : [])]
    const leftOut = left.length ? ['Để lại, hãy xem riêng trên web:', ...left] : []
    // khongCo embeds a raw title for the web card; the tool says its own words.
    if (h.khongCo) return { text: [leftOut.length ? 'Chưa có hồ sơ nào duyệt nhanh được.' : 'Không có hồ sơ hợp lệ nào duyệt nhanh được trong Việc cần làm của bạn.', ...leftOut].join('\n'), log }
    // The list has no passkey flag: each candidate's own detail says whether the chat may decide it.
    // A detail that cannot be read is left out too: the chat cannot tell whether it needs a passkey.
    const dets = await Promise.all(h.muc!.map((m) => c.get<TaskDetailReply>(`/api/tasks/${encodeURIComponent(m.id)}`).catch(() => null)))
    const pk = h.muc!.filter((m, i) => dets[i]?.status !== 200 || needsPasskey(dets[i]!.body))
    const pkLines = pk.map((m) => `- ${typed(sv(m.dong), 300)}: ${dets[h.muc!.indexOf(m)]?.status === 200 ? 'cần xác nhận bằng vân tay hoặc khuôn mặt' : 'chưa đọc được chi tiết hồ sơ'}, hãy duyệt trên web. ${c.link(`viec/${encodeURIComponent(m.id)}`)}`)
    const muc = h.muc!.filter((m) => !pk.includes(m))
    if (!muc.length) return { text: ['Chưa có hồ sơ nào duyệt nhanh được.', 'Để lại, hãy xem riêng trên web:', ...pkLines, ...left].join('\n'), log: { ...log, ket: 'để lại trên web' } }
    const ids = muc.map((m) => m.id)
    const body = [pk.length ? `Duyệt nhanh ${muc.length} hồ sơ hợp lệ` : h.tieuDe, ...muc.map((m) => `- ${typed(sv(m.dong), 300)}: ${sv(m.lyDo)}`), ...(pkLines.length || left.length ? ['Để lại, hãy xem riêng trên web:', ...pkLines, ...left] : []),
      `Tổng: ${vnd(muc.reduce((s, m) => s + (m.soTien ?? 0), 0))}`].join('\n')
    const ma = c.the.dat(c.sub, { loai: 'duyet', ids, cau: `duyệt ${ids.length} hồ sơ qua MCP` })
    return { log, text: `${body}\nMã xác nhận: ${ma} (${TTL}).` }
  },
}
const duyetNhanhOf = (c: ToolCtx) => createChuanBi({ get: async (p: string) => { const r = await c.get(p); return r.status === 200 ? r.body : null }, post: async () => null } as Parameters<typeof createChuanBi>[0])

const chuanBiTraLai: McpTool<{ viec: string; quyetDinh: 'bo-sung' | 'tu-choi'; yKien: string }> = {
  name: 'chuan_bi_tra_lai', title: 'Chuẩn bị trả lại hoặc từ chối', kind: 'prepare', for: 'anyone', routes: [['GET', '/api/tasks'], ['GET', '/api/tasks/:id']],
  description: 'Chuẩn bị trả lại hồ sơ để bổ sung (bo-sung) hoặc từ chối (tu-choi) kèm ý kiến của người dùng. Không dùng cho duyệt: duyệt chỉ qua chuan_bi_duyet. Chưa làm gì cho đến khi gọi xac_nhan.',
  input: { type: 'object', properties: {
    viec: { type: 'string', description: 'Mã việc (task id) trong viec_cho_duyet' },
    quyetDinh: { type: 'string', enum: ['bo-sung', 'tu-choi'], description: 'bo-sung = trả lại để bổ sung, tu-choi = từ chối' },
    yKien: { type: 'string', minLength: 1, maxLength: 2000, description: 'Ý kiến gửi kèm, nguyên văn của người dùng' },
  }, required: ['viec', 'quyetDinh', 'yKien'], additionalProperties: false },
  async run({ viec, quyetDinh, yKien }, c) {
    const log = { cau: `chuan_bi_tra_lai ${idOf(viec)}` }
    // The schema enum is not enough: a tool is also reachable with a wrong schema, and every review step offers duyet.
    if (!Object.hasOwn(WORD, quyetDinh)) return { text: NO_DUYET, log }
    if (typeof yKien !== 'string' || !yKien.trim() || yKien.length > 2000) return { text: 'Ý kiến cần từ 1 đến 2000 ký tự.', log }
    const web = c.link(`viec/${encodeURIComponent(viec)}`)
    if (yKien.includes('"""') || looksLikeCode(yKien)) return { text: 'Ý kiến có đoạn không hiển thị nguyên văn được trong trò chuyện, hãy xử lý trên web: ' + web, log }
    const [d, l] = await Promise.all([c.get<TaskDetailReply>(`/api/tasks/${encodeURIComponent(viec)}`), rowOf(viec, c)])
    if (d.status !== 200) return { text: msg(d, 'Không đọc được hồ sơ.'), isError: !refused(d.status), log }
    if (l.r) return { text: msg(l.r, 'Không đọc được danh sách việc.'), isError: !refused(l.r.status), log }
    if (needsPasskey(d.body)) return { text: PASSKEY(web), log: { ...log, ket: 'cần vân tay hoặc khuôn mặt' } }
    const options = (d.body.form ?? []).find((p) => p.id === 'decision' && p.writable !== false)?.enumValues ?? []
    const no = noDecision(l.row, d.body.processKey) ?? (d.body.mode !== 'review' ? 'không phải bước duyệt' : !options.some((o) => o.id === quyetDinh) ? `không có lựa chọn ${WORD[quyetDinh]}` : null)
    if (no) return { text: toWeb(no, web), log }
    const ten = sv(l.row!.title ?? l.row!.name, 'title')
    const ma = c.the.dat(c.sub, { loai: 'tra-lai', taskId: viec, quyetDinh, yKien, cau: `${quyetDinh === 'tu-choi' ? 'từ chối' : 'trả lại'} hồ sơ ${viec} qua MCP` })
    return { log, text: `Sắp ${WORD[quyetDinh]} hồ sơ ${typed(ten, 200)}\n${quoted('Ý kiến sẽ gửi', yKien)}\nMã xác nhận: ${ma} (${TTL}).` }
  },
}

const isFile = (f: { id: string; type?: string }): boolean => f.id === 'attachment' || f.type === 'file'
const NO_SHOW = '(có dòng trùng dòng mã của hệ thống, xem trên web)'
const safe = (s: string): string => (looksLikeCode(s) ? NO_SHOW : s)
const shown = (s: string): string => (s === '' ? '(trống)' : typed(s))

const chuanBiBoSung: McpTool<{ viec: string; giaTri?: Record<string, string | number | boolean> }> = {
  name: 'chuan_bi_bo_sung', title: 'Chuẩn bị bổ sung hồ sơ', kind: 'prepare', for: 'anyone', routes: [['GET', '/api/tasks/:id']],
  description: 'Chuẩn bị bổ sung một hồ sơ của chính người dùng đã bị trả lại. Không truyền giaTri thì trả về ý kiến người duyệt và các trường sửa được (kèm mã trường). Có giaTri thì trả về thẻ để người dùng xem cùng mã xác nhận; chưa gửi gì cho đến khi gọi xac_nhan. Tệp đính kèm không làm được ở đây.',
  input: { type: 'object', properties: {
    viec: { type: 'string', description: 'Mã việc (task id) của bước bổ sung, có trong hom_nay hoặc ho_so_cua_toi' },
    giaTri: { type: 'object', description: 'Giá trị mới của từng trường cần sửa: khóa là mã trường, giá trị là chuỗi, số hoặc đúng/sai', additionalProperties: { type: ['string', 'number', 'boolean'] } },
  }, required: ['viec'], additionalProperties: false },
  async run({ viec, giaTri }, c) {
    const log = { cau: `chuan_bi_bo_sung ${idOf(viec)}` }
    const web = c.link(`viec/${encodeURIComponent(viec)}`)
    const d = await c.get<TaskDetailReply>(`/api/tasks/${encodeURIComponent(viec)}`)
    if (d.status !== 200) return { text: msg(d, 'Không đọc được hồ sơ.'), isError: !refused(d.status), log: { ...log, ket: 'không đọc được' } }
    if (isSystemProcess(d.body.processKey)) return { text: toWeb(SYSTEM, web), log: { ...log, ket: 'dữ liệu của phòng' } }
    if (d.body.mode !== 'supplement') return { text: `Đây không phải bước bổ sung của bạn, hãy xem trên web: ${web}`, log: { ...log, ket: 'không phải bước bổ sung' } }
    if (needsPasskey(d.body)) return { text: PASSKEY(web), log: { ...log, ket: 'cần vân tay hoặc khuôn mặt' } }
    const writable = (d.body.form ?? []).filter((f) => f.writable)
    // A device field is sent to the web like a file field.
    const isOut = (f: TaskFormField): boolean => isFile(f) || isDevice(f)
    const fields = writable.filter((f) => !isOut(f))
    const files = writable.filter(isOut)
    const given = giaTri ?? {}
    if (Object.keys(given).some((k) => files.some((f) => f.id === k)) || files.some((f) => f.required && !String(f.value ?? '').trim())) {
      return { text: `Bổ sung này cần đính kèm tệp hoặc dữ liệu từ thiết bị (ảnh, chữ ký, vị trí, mã quét), việc này phải làm trên web: ${web}`, log: { ...log, ket: 'cần tệp' } }
    }
    const unknown = Object.keys(given).filter((k) => !fields.some((f) => f.id === k))
    if (unknown.length) return { text: `Không có trường ${unknown.slice(0, 10).map((k) => typed(k, 60)).join(', ')} để bổ sung. Hãy gọi chuan_bi_bo_sung không có giaTri để xem các trường.`, log: { ...log, ket: 'trường lạ' } }
    const cur = (f: TaskFormField): string => String(f.value ?? '').trim()
    const values: Record<string, string> = Object.fromEntries(writable.map((f) => [f.id, String(f.value ?? '')]))
    const changed: Array<[TaskFormField, string, string]> = []
    for (const f of fields) {
      if (!Object.hasOwn(given, f.id)) continue
      const v = given[f.id]
      if (!['string', 'number', 'boolean'].includes(typeof v)) return { text: `Giá trị trường ${typed(f.name, 60)} phải là chữ, số hoặc đúng/sai.`, log: { ...log, ket: 'giá trị sai kiểu' } }
      const whole = f.type === 'long' ? readWhole(v) : null
      const s = String(whole ?? v)
      if (looksLikeCode(s)) return { text: `Giá trị trường ${typed(f.name, 60)} có một dòng trùng với dòng mã của hệ thống, hãy viết lại.`, log: { ...log, ket: 'giá trị lạ' } }
      if (s.length > 2000 || s.includes('"""')) return { text: `Giá trị trường ${typed(f.name, 60)} quá dài để xem lại trong trò chuyện, hãy bổ sung trên web: ${web}`, log: { ...log, ket: 'quá dài' } }
      if (f.type === 'enum' && s.trim() && !(f.enumValues ?? []).some((e) => e.id === s.trim())) return { text: `Trường ${typed(f.name, 60)} chỉ nhận: ${(f.enumValues ?? []).map((e) => `${e.id} = ${typed(e.name, 60)}`).join('; ')}.`, log: { ...log, ket: 'lựa chọn sai' } }
      if (f.type === 'long' && s.trim() && whole === null) return { text: `Trường ${typed(f.name, 60)} phải là số nguyên.`, log: { ...log, ket: 'giá trị sai kiểu' } }
      if (f.type === 'date' && s.trim() && !isDay(s.trim())) return { text: `Trường ${typed(f.name, 60)} ${BAD_DAY}.`, log: { ...log, ket: 'giá trị sai kiểu' } }
      if (s.trim() !== cur(f)) { changed.push([f, cur(f), s.trim()]); values[f.id] = s }
    }
    const title = sv(d.body.form?.find((f) => f.id === 'title')?.value || d.body.details?.find((f) => f.id === 'title')?.value || d.body.name, 'title')
    const asked = d.body.lastComment ? [quoted(REVIEWER, safe(String(sv(d.body.lastComment))))] : []
    if (!changed.length) {
      const list = fields.map((f) => `- ${f.id}: ${typed(f.name, 100)}${f.required ? ' · bắt buộc' : ''} · hiện tại: ${shown(safe(sv(cur(f), f.id, f.name, { field: true })).slice(0, 200))}${f.enumValues?.length ? ` · chọn: ${f.enumValues.map((e) => `${e.id} = ${typed(e.name, 60)}`).join('; ')}` : ''}`)
      return { log: { ...log, ket: 'chưa có giá trị mới' }, text: [`Hồ sơ ${typed(title, 200)} đang chờ bạn bổ sung.`, ...asked, 'Các trường sửa được:', ...list,
        'Hãy hỏi người dùng nội dung cần bổ sung rồi gọi lại chuan_bi_bo_sung với giaTri.'].join('\n') }
    }
    const missing = fields.filter((f) => f.required && !values[f.id].trim()).map((f) => f.name)
    if (missing.length) return { text: `Còn thiếu: ${missing.slice(0, 10).map((n) => typed(n, 60)).join(', ')}. Hãy hỏi người dùng rồi chuẩn bị lại.`, log: { ...log, ket: 'thiếu trường' } }
    const lines = changed.map(([f, old, now]) => {
      const o = safe(sv(old, f.id, f.name, { field: true }))
      return oneLine(now) && (o === '' || oneLine(o)) && o !== NO_SHOW ? `- ${typed(f.name, 100)}: ${shown(o)} → ${typed(now)}`
        : `${quoted(`${typed(f.name, 100)} (cũ)`, o || '(trống)')}\n${quoted(`${typed(f.name, 100)} (mới)`, now)}`
    })
    const body = [`Sắp gửi bổ sung hồ sơ ${typed(title, 200)}`, ...asked, ...lines].join('\n')
    if (body.length > MAX_TEXT - 200) return { text: `Bổ sung quá dài để xem lại trong trò chuyện, hãy làm trên web: ${web}`, log: { ...log, ket: 'quá dài' } }
    const ma = c.the.dat(c.sub, { loai: 'bo-sung', taskId: viec, values, ten: title })
    return { log: { ...log, ket: 'đã chuẩn bị' }, text: `${body}\nMã xác nhận: ${ma} (${TTL}).` }
  },
}

const boSung = async (card: BoSungCard, c: ToolCtx): Promise<ToolResult> => {
  const log = { cau: `xac_nhan bo-sung ${idOf(card.taskId)}` }
  const id = encodeURIComponent(card.taskId)
  const d = await c.get<TaskDetailReply>(`/api/tasks/${id}`)
  if (d.status !== 200) return { text: msg(d, 'Không đọc được hồ sơ.'), isError: !refused(d.status), log: { ...log, ket: 'không đọc được' } }
  if (isSystemProcess(d.body.processKey)) return { text: toWeb(SYSTEM, c.link(`viec/${id}`)), log: { ...log, ket: 'không làm' } }
  if (d.body.mode !== 'supplement') return { text: `Đây không còn là bước bổ sung của bạn, hãy xem trên web: ${c.link(`viec/${id}`)}`, log: { ...log, ket: 'không làm' } }
  if (needsPasskey(d.body)) return { text: PASSKEY(c.link(`viec/${id}`)), log: { ...log, ket: 'cần vân tay hoặc khuôn mặt' } }
  const r = await c.post(`/api/tasks/${id}`, { values: card.values })
  if (r.status !== 200) return { text: msg(r, 'Chưa gửi được bổ sung.'), isError: true, log: { ...log, ket: 'không gửi được' } }
  return { text: `Đã gửi bổ sung ${typed(sv(card.ten, 'title'), 200)}.`, log: { ...log, ket: 'đã gửi' } }
}

const duyet = async (card: DuyetCard, c: ToolCtx): Promise<ToolResult> => {
  const h = await duyetNhanhOf(c).duyetNhanh({ text: '', tien: {}, ids: card.ids }).catch(() => null) as DuyetNhanhResult | null
  const log = { cau: `xac_nhan duyet ${card.ids.length}` }
  if (!h) return { text: 'Chưa đọc được danh sách việc chờ, hãy chuẩn bị lại.', isError: true, log: { ...log, ket: 'không đọc được' } }
  const ok = new Set((h.muc ?? []).map((m) => m.id))
  const first = card.ids.filter((id) => ok.has(id))
  const link = (id: string): string => c.link(`viec/${encodeURIComponent(id)}`)
  // The quick approval leaves a system task out silently: name it for what it is, not as gone.
  const gone = card.ids.filter((id) => !ok.has(id) && !(h.boQua ?? []).some((b) => b.id === id))
  const rows = gone.length ? await rowsOf(c) : null
  const dropped = card.ids.filter((id) => !ok.has(id)).map((id) => `- ${id}: ${sv((h.boQua ?? []).find((b) => b.id === id)?.lyDo) || (isSystemProcess(rows?.find((t) => t.id === id)?.processKey) ? SYSTEM : GONE)}. ${link(id)}`)
  // The task is read again: it may have gained a passkey step or left the person's reach since the card.
  const dets = await Promise.all(first.map((id) => c.get<TaskDetailReply>(`/api/tasks/${encodeURIComponent(id)}`)))
  const eligible: string[] = []
  first.forEach((id, i) => {
    const d = dets[i]
    if (d.status !== 200) dropped.push(`- ${id}: ${msg(d, 'Không đọc được hồ sơ.')} ${link(id)}`)
    else if (isSystemProcess(d.body?.processKey)) dropped.push(`- ${id}: ${SYSTEM}. ${link(id)}`)
    else if (needsPasskey(d.body)) dropped.push(`- ${id}: cần xác nhận bằng vân tay hoặc khuôn mặt, hãy duyệt trên web. ${link(id)}`)
    else eligible.push(id)
  })
  if (!eligible.length) return { text: ['Không còn hồ sơ nào trong thẻ duyệt nhanh được.', ...dropped].join('\n'), log: { ...log, ket: 'không duyệt' } }
  const r = await c.post<TaskBatchReply>('/api/tasks/batch', { ids: eligible, values: { decision: 'duyet' }, troLy: { viec: 'duyet-nhanh', cau: card.cau, kenh: 'mcp' } })
  if (r.status !== 200) return { text: msg(r, 'Chưa duyệt được.'), isError: true, log: { ...log, ket: 'không duyệt được' } }
  const done = r.body?.done ?? []
  const skipped = (r.body?.skipped ?? []).map((x) => `- ${x.id}: ${typed(sv(x.message), 300)}`)
  const unconfirmed = (r.body?.unconfirmed ?? []).map((x) => `- ${x.id}: ${typed(sv(x.message), 300)}. ${link(x.id)}`)
  return { log: { ...log, ket: `đã duyệt ${done.length}` },
    text: [`Đã duyệt ${done.length} hồ sơ.`, ...(skipped.length ? ['Chưa duyệt được:', ...skipped] : []),
      ...(unconfirmed.length ? ['Các hồ sơ chưa xác nhận được kết quả, hãy kiểm tra lại trên web trước khi duyệt lại:', ...unconfirmed] : []), ...(dropped.length ? ['Không còn trong thẻ:', ...dropped] : [])].join('\n') }
}

const traLai = async (card: TraLaiCard, c: ToolCtx): Promise<ToolResult> => {
  if (!Object.hasOwn(WORD, card.quyetDinh)) return { text: NO_DUYET, log: { cau: 'xac_nhan tra-lai', ket: 'từ chối thẻ' } }
  const log = { cau: `xac_nhan tra-lai ${idOf(card.taskId)}` }
  const web = c.link(`viec/${encodeURIComponent(card.taskId)}`)
  const [d, l] = await Promise.all([c.get<TaskDetailReply>(`/api/tasks/${encodeURIComponent(card.taskId)}`), rowOf(card.taskId, c)])
  if (d.status !== 200) return { text: msg(d, 'Không đọc được hồ sơ.'), isError: !refused(d.status), log: { ...log, ket: 'không đọc được' } }
  if (l.r) return { text: msg(l.r, 'Không đọc được danh sách việc.'), isError: true, log }
  const no = noDecision(l.row, d.body.processKey)
  if (no) return { text: toWeb(no, web), log: { ...log, ket: 'không làm' } }
  if (needsPasskey(d.body)) return { text: PASSKEY(web), log: { ...log, ket: 'cần vân tay hoặc khuôn mặt' } }
  const r = await c.post(`/api/tasks/${encodeURIComponent(card.taskId)}`, { values: { decision: card.quyetDinh, comment: card.yKien }, troLy: { viec: 'soan-y-kien', cau: card.cau, kenh: 'mcp' } })
  if (r.status !== 200) return { text: msg(r, 'Chưa làm được.'), isError: true, log: { ...log, ket: 'không làm được' } }
  return { text: `Đã ${WORD[card.quyetDinh]} hồ sơ ${typed(sv(l.row!.title ?? l.row!.name, 'title'), 200)}.`, log: { ...log, ket: 'đã làm' } }
}

const CHAY: Record<ChatCard['loai'], (card: never, c: ToolCtx) => Promise<ToolResult>> = { gui, duyet, 'tra-lai': traLai, 'bo-sung': boSung, nhac: nhacChay }

const xacNhan: McpTool<{ ma: string }> = {
  name: 'xac_nhan', title: 'Xác nhận', kind: 'confirm', for: 'anyone', routes: [['GET', '/api/tasks'], ['GET', '/api/tasks/:id'], ['GET', '/api/tasks/:id/impact'], ['POST', '/api/requests'], ['POST', '/api/tasks/:id'], ['POST', '/api/tasks/batch'], ['GET', '/api/ban-tin'], ['POST', '/api/ban-tin/nhac']],
  description: 'Làm đúng việc đã chuẩn bị bằng mã xác nhận. Chỉ gọi sau khi chính người dùng đã đồng ý trong tin nhắn của họ.',
  input: { type: 'object', properties: { ma: { type: 'string', description: 'Mã xác nhận của thẻ' } }, required: ['ma'], additionalProperties: false },
  async run({ ma }, c) {
    const card = c.the.lay(c.sub, String(ma).trim().toLowerCase())
    if (!card || !Object.hasOwn(CHAY, card.loai)) return { text: BAD_CODE, log: { cau: 'xac_nhan', ket: 'mã sai' } }
    return CHAY[card.loai](card as never, c)
  },
}

export const ghiTools: McpTool[] = [chuanBiGui, chuanBiDuyet, chuanBiTraLai, chuanBiBoSung, xacNhan]

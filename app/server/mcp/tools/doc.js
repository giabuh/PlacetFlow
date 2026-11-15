// SPDX-License-Identifier: Apache-2.0
// The MCP tools that only read (the requester's today, the request catalogue, their own requests); routes.js takes them from here.
import { rows, typed, refused } from '../van-ban.js'

const none = { type: 'object', properties: {}, additionalProperties: false }
const enc = encodeURIComponent
const days = (t) => Math.max(0, Math.floor((Date.now() - Date.parse(t)) / 864e5))
// A part whose route is not 200 is left out.
const ok = (r) => (r.status === 200 ? r.body : null)

const homNay = {
  name: 'hom_nay', title: 'Hôm nay', kind: 'read', input: none,
  description: 'Tình hình hôm nay của người đang đăng nhập: số liệu tổng quan, việc đang chờ họ duyệt, hồ sơ của họ cần bổ sung và bản tin.',
  async run(_, c) {
    const res = await Promise.all(['/api/me', '/api/overview?days=7', '/api/tasks', '/api/requests', '/api/ban-tin?gon=1'].map((p) => c.get(p)))
    if (res.every((r) => r.status !== 200)) return { text: 'Không đọc được thông tin hôm nay.', isError: true }
    const [me, overview, tasks, requests, ban] = res.map(ok)
    const out = []
    if (me) out.push(`Người dùng: ${me.username}; vai trò: ${(me.roles ?? []).join(', ') || 'không có'}`)
    if (overview?.cards?.length) out.push('Tổng quan 7 ngày:\n' + rows(overview.cards, (k) => `- ${k.label}: ${k.value}${k.note ? ` (${k.note})` : ''}`))
    if (Array.isArray(tasks) && tasks.length) out.push(`Việc đang chờ bạn: ${tasks.length}\n` + rows(tasks.slice(0, 5), (t) =>
      `- ${typed(t.title ?? t.name)} · ${t.process ?? ''} · chờ ${days(t.createTime)} ngày · AI: ${t.aiVerdict ?? 'chưa rõ'} · tác động: ${t.impactLevel ?? 'chưa rõ'}`))
    const back = Array.isArray(requests) ? requests.filter((r) => r.taskId) : []
    if (back.length) out.push('Hồ sơ của bạn đang chờ bạn bổ sung (làm trên web):\n' + rows(back, (r) => `- ${typed(r.title)} · ${c.link(`viec/${r.taskId}`)}`))
    if (ban?.items?.length) out.push('Bản tin:\n' + rows(ban.items, (i) => `- ${typed(i.text, 300)}`))
    return { text: out.join('\n\n') || 'Không đọc được thông tin hôm nay.' }
  },
}

const danhMucDeNghi = {
  name: 'danh_muc_de_nghi', title: 'Danh mục đề nghị', kind: 'read', input: none,
  description: 'Các loại đề nghị bạn được gửi: mã, mô tả và từng trường cần điền (mã trường, kiểu, bắt buộc, lựa chọn).',
  async run(_, c) {
    const r = await c.get('/api/processes')
    if (r.status !== 200 || !Array.isArray(r.body)) return { text: refused(r.status) ?? 'Không đọc được danh mục.', isError: !refused(r.status) }
    if (!r.body.length) return { text: 'Bạn chưa có loại đề nghị nào để gửi.' }
    return { text: rows(r.body, (p) => `${p.name} (mã: ${p.id})${p.description ? `\n  ${p.description}` : ''}\n` + (p.fields ?? []).map((f) =>
      `  - ${f.id}: ${f.name ?? ''} · ${f.type}${f.required ? ' · bắt buộc' : ''}${f.enumValues?.length ? ` · chọn: ${f.enumValues.map((e) => `${e.id} = ${e.name}`).join('; ')}` : ''}${f.hint ? ` · gợi ý: ${f.hint}` : ''}`).join('\n')) }
  },
}

const STATE = { done: 'xong', current: 'hiện tại', next: 'tiếp theo', maybe: 'có thể' }

const hoSoCuaToi = {
  name: 'ho_so_cua_toi', title: 'Hồ sơ của tôi', kind: 'read',
  input: { type: 'object', properties: { ma: { type: 'string', description: 'Mã hồ sơ (process instance id) để xem các bước' } }, additionalProperties: false },
  description: 'Các hồ sơ bạn đã gửi và tình trạng; truyền ma để xem các bước của một hồ sơ.',
  async run({ ma } = {}, c) {
    const r = await c.get(ma ? `/api/requests/${enc(ma)}/timeline` : '/api/requests')
    if (r.status !== 200) return { text: refused(r.status) ?? 'Không đọc được hồ sơ.', isError: !refused(r.status) }
    if (ma) {
      const t = r.body
      return { text: [`${typed(t.title)} · ${t.status ?? ''}${t.progress ? ` · bước ${t.progress.at}/${t.progress.of}` : ''}`,
        ...(t.steps ?? []).map((s) => `- ${s.name}: ${STATE[s.state] ?? s.state}`)].join('\n') }
    }
    if (!r.body.length) return { text: 'Bạn chưa gửi hồ sơ nào.' }
    return { text: rows(r.body, (q) => `- ${typed(q.title)} · mã: ${q.process_instance_id} · ${q.status ?? ''}${q.guidance?.summary ? ` · ${q.guidance.summary}` : ''}${q.taskId ? ` · cần bổ sung (làm trên web): ${c.link(`viec/${q.taskId}`)}` : ''}`) }
  },
}

export const docTools = [homNay, danhMucDeNghi, hoSoCuaToi]

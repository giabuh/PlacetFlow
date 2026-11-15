// SPDX-License-Identifier: Apache-2.0
// The MCP tools that prepare or change something: a prepare tool lays out what will be done and a one-time code, xac_nhan
// does it only after the person has said yes. routes.js takes the list from here.
import { typed, refused } from '../van-ban.js'

const TTL = 'dùng một lần, trong 5 phút'
const BAD_CODE = 'Mã không hợp lệ, đã dùng hoặc đã hết hạn. Hãy chuẩn bị lại.'
const msg = (r, fallback) => r.body?.message ?? refused(r.status) ?? fallback

const chuanBiGui = {
  name: 'chuan_bi_gui', title: 'Chuẩn bị gửi đề nghị', kind: 'prepare',
  description: 'Chuẩn bị gửi một đề nghị: kiểm tra các giá trị và trả về thẻ để người dùng xem cùng mã xác nhận. Chưa gửi gì cho đến khi gọi xac_nhan. Dùng danh_muc_de_nghi để biết mã loại đề nghị và mã trường.',
  input: { type: 'object', properties: {
    quyTrinhId: { type: 'string', description: 'Mã loại đề nghị (id trong danh_muc_de_nghi)' },
    giaTri: { type: 'object', description: 'Giá trị từng trường: khóa là mã trường, giá trị là chuỗi hoặc số', additionalProperties: { type: ['string', 'number'] } },
  }, required: ['quyTrinhId', 'giaTri'], additionalProperties: false },
  async run({ quyTrinhId, giaTri }, c) {
    const list = await c.get('/api/processes')
    if (list.status !== 200 || !Array.isArray(list.body)) return { text: msg(list, 'Không đọc được danh mục.'), isError: true }
    const p = list.body.find((x) => x.id === quyTrinhId)
    const log = { cau: `chuan_bi_gui ${String(quyTrinhId).slice(0, 100)}` }
    if (!p) return { text: 'Không có đề nghị này trong danh mục của bạn', log }
    if ((p.fields ?? []).some((f) => f.id === 'attachment' && f.required)) {
      return { text: `${p.name} cần đính kèm tệp, việc này phải làm trên web: ${c.link(`quy-trinh/${p.key ?? p.id}`)}`, log }
    }
    const pre = await c.post('/api/agent/preflight', { processId: p.id, values: giaTri })
    if (pre.status !== 200) return { text: msg(pre, 'Chưa kiểm tra được đề nghị này.'), isError: true, log }
    if (pre.body.missing?.length) return { text: `Còn thiếu: ${pre.body.missing.map((m) => m.name).join(', ')}. Hãy hỏi người dùng rồi chuẩn bị lại.`, log }
    const ma = c.the.dat(c.sub, { loai: 'gui', processId: p.id, values: giaTri, ten: p.name })
    const name = (id) => (p.fields ?? []).find((f) => f.id === id)?.name ?? id
    const reasons = pre.body.rule?.reasons ?? []
    return { log, text: [`Sắp gửi: ${p.name}`,
      ...Object.entries(giaTri).map(([k, v]) => `- ${name(k)}: ${typed(v)}`),
      ...(pre.body.review ? [`Kiểm tra trước: ${pre.body.review}`] : []),
      ...reasons.map((r) => `- ${r}`),
      `Mã xác nhận: ${ma} (${TTL}).`].join('\n') }
  },
}

const gui = async (card, c) => {
  const r = await c.post('/api/requests', { processId: card.processId, values: card.values })
  const log = { cau: `xac_nhan gui ${card.processId}`, ket: r.status === 200 ? 'đã gửi' : 'không gửi được' }
  if (r.status === 200) return { text: `Đã gửi ${card.ten}: ${typed(r.body?.title)}. Theo dõi tại ${c.link('de-nghi')}`, log }
  return { text: msg(r, 'Chưa gửi được đề nghị này.'), isError: true, log }
}

const CHAY = { gui }

const xacNhan = {
  name: 'xac_nhan', title: 'Xác nhận', kind: 'confirm',
  description: 'Làm đúng việc đã chuẩn bị bằng mã xác nhận. Chỉ gọi sau khi chính người dùng đã đồng ý trong tin nhắn của họ.',
  input: { type: 'object', properties: { ma: { type: 'string', description: 'Mã xác nhận của thẻ' } }, required: ['ma'], additionalProperties: false },
  async run({ ma }, c) {
    const card = c.the.lay(c.sub, String(ma).trim().toLowerCase())
    if (!card) return { text: BAD_CODE, log: { cau: 'xac_nhan', ket: 'mã sai' } }
    return CHAY[card.loai](card, c)
  },
}

export const ghiTools = [chuanBiGui, xacNhan]

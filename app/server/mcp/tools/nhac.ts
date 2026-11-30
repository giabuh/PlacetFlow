// SPDX-License-Identifier: Apache-2.0
// The MCP tools that remind people: a chat card, done through xac_nhan (ghi.ts runs nhacChay).
import { typed, refused, idOf } from '../van-ban.ts'
import { AUD } from '../vai-tro.ts'
import * as che from '../che.ts'
import { show, resolve } from './ekg.ts'
import type { BanTinItem, BanTinNhacReply, BanTinReply, McpTool, NhacCard, ToolCtx, ToolResponse, ToolResult } from '../types.ts'

// A value the server read, masked for the chat (kind D becomes empty).
const sv = (v: unknown, key = 'text', label: unknown = key): string => che.value(key, label, v) as string ?? ''
const TTL = 'dùng một lần, trong 5 phút'
const GONE = 'Mục này không còn trong bản tin của bạn.'
const itemOf = async (key: string, c: ToolCtx): Promise<{ item?: BanTinItem; r?: ToolResponse<BanTinReply> }> => {
  const r = await c.get<BanTinReply>('/api/ban-tin?gon=1')
  return r.status === 200 ? { item: (r.body?.items ?? []).find((i) => i.key === key) } : { r }
}

const chuanBiNhac: McpTool<{ muc: string }> = {
  name: 'chuan_bi_nhac_duyet', title: 'Chuẩn bị nhắc người duyệt', kind: 'prepare', for: [AUD.BGD, AUD.TRUONG], routes: [['GET', '/api/ban-tin']],
  description: 'Chuẩn bị nhắc những người đang giữ các hồ sơ quá hạn của một mục trong bản tin (mã mục lấy từ ban_tin_rui_ro). Trả về thẻ để người dùng xem cùng mã xác nhận; chưa nhắc ai cho đến khi gọi xac_nhan.',
  input: { type: 'object', properties: { muc: { type: 'string', description: 'Mã của mục trong bản tin (từ ban_tin_rui_ro)' } }, required: ['muc'], additionalProperties: false },
  async run({ muc }, c) {
    const log = { cau: `chuan_bi_nhac_duyet ${idOf(muc ? show(c.sub, muc) : muc)}` }
    if (typeof muc !== 'string' || !muc) return { text: 'Cần mã mục trong bản tin.', log }
    // ban_tin_rui_ro prints a key that embeds a graph key as ref:..., so the item key is resolved first.
    const key = resolve(c.sub, muc)
    if (!key) return { text: GONE, log: { ...log, ket: 'không có mục' } }
    const { item, r } = await itemOf(key, c)
    if (r) return { text: refused(r.status) ?? 'Không đọc được bản tin.', isError: !refused(r.status), log }
    if (!item) return { text: GONE, log: { ...log, ket: 'không có mục' } }
    const ma = c.the.dat(c.sub, { loai: 'nhac', key })
    const units = item.units?.length ? ` · đơn vị: ${item.units.map((u) => sv(u)).join(', ')}` : ''
    return { log: { ...log, ket: 'đã chuẩn bị' }, text: `Sắp nhắc người duyệt của mục: ${typed(sv(item.text), 400)}${units}\nMỗi người đang giữ hồ sơ quá hạn của mục này (trừ bạn) nhận một tin nhắn riêng qua chat, mỗi ngày một lần.\nMã xác nhận: ${ma} (${TTL}).` }
  },
}

// Runs the card at xac_nhan: the item is read again, because it may have gone since the card was made.
export const nhacChay = async (card: NhacCard, c: ToolCtx): Promise<ToolResult> => {
  const log = { cau: `xac_nhan nhac ${idOf(show(c.sub, card.key))}` }
  const { item, r } = await itemOf(card.key, c)
  if (r) return { text: refused(r.status) ?? 'Không đọc được bản tin, hãy chuẩn bị lại.', isError: !refused(r.status), log }
  if (!item) return { text: GONE, log: { ...log, ket: 'không còn mục' } }
  const p = await c.post<BanTinNhacReply>('/api/ban-tin/nhac', { key: card.key })
  if (p.status === 409) return { text: 'Kênh chat đang tắt nên chưa nhắc được.', log: { ...log, ket: 'chat tắt' } }
  if (p.status !== 200) return { text: sv(p.body?.message) || refused(p.status) || 'Chưa nhắc được.', isError: !refused(p.status), log: { ...log, ket: 'không nhắc được' } }
  const names = [...(p.body?.nguoiNhan ?? []), ...(p.body?.daNhac ?? [])].slice(0, 20).map((n) => sv(n.ten, 'name'))
  return { text: `${sv(p.body?.thongBao)}${names.length ? ` Người duyệt: ${names.join(', ')}.` : ''}`, log: { ...log, ket: 'đã nhắc' } }
}

export const nhacTools: McpTool[] = [chuanBiNhac]

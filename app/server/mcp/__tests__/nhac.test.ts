// SPDX-License-Identifier: Apache-2.0
// chuan_bi_nhac_duyet and its xac_nhan branch, against a fake context that answers like the routes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nhacTools } from '../tools/nhac.ts'
import { ghiTools } from '../tools/ghi.ts'
import { createThe } from '../the.ts'
import { allowed } from '../reach.ts'
import { sees, AUD } from '../vai-tro.ts'
import type { BanTinItem, ChatCard, ToolCtx, ToolResult } from '../types.ts'

const nhac = nhacTools[0]
const xac = ghiTools.find((t) => t.name === 'xac_nhan')!
const ITEM: BanTinItem = { key: 'overdue:mua-sam:b1', level: 'cao', text: 'Mua sắm quá hạn, gọi 0912345678', units: ['Kho'] }
type NhacCtxOpts = { items?: BanTinItem[]; status?: number; post?: { status: number; body: Record<string, unknown> } }
type NhacState = { items: BanTinItem[]; status: number }
function ctx({ items = [ITEM], status = 200, post = { status: 200, body: { thongBao: 'Đã xếp hàng nhắc 1 người duyệt.', nguoiNhan: [{ ten: 'Lan' }], daNhac: [] } } }: NhacCtxOpts = {}) {
  const posts: Array<[string, unknown]> = []
  return { posts, the: createThe<ChatCard>(), sub: 'u1', items, state: { items, status },
    get: async (p: string) => { assert.ok(allowed(nhac.routes, 'GET', p), 'undeclared ' + p); return ctxState.status === 200 ? { status: 200, body: { items: ctxState.items } } : { status: ctxState.status, body: null } },
    post: async (p: string, b: unknown) => { assert.ok(allowed(xac.routes, 'POST', p), 'undeclared ' + p); posts.push([p, b]); return post } } as unknown as ToolCtx & { posts: Array<[string, unknown]>; items: BanTinItem[]; state: NhacState }
}
let ctxState: NhacState
const make = (o?: NhacCtxOpts) => { const c = ctx(o); ctxState = c.state; return c }
const code = (r: ToolResult) => /Mã xác nhận: ([0-9a-f]{8})/.exec(r.text)?.[1]

test('visible to leaders and unit heads only', () => {
  assert.ok(sees(nhac, [AUD.BGD]) && sees(nhac, ['truong-kt']) && !sees(nhac, ['nhan-vien']))
})

test('prepare shows the item, masks typed text and posts nothing', async () => {
  const c = make()
  const r = await nhac.run({ muc: ITEM.key }, c)
  assert.ok(r.text.includes('Mua sắm quá hạn') && r.text.includes('Kho') && !r.text.includes('0912345678'))
  assert.equal(c.posts.length, 0)
  assert.deepEqual(c.the.lay('u1', code(r)!), { loai: 'nhac', key: ITEM.key })
})

test('prepare refuses an unknown item and a refused read, with no code', async () => {
  assert.equal(code(await nhac.run({ muc: 'x' }, make())), undefined)
  const r = await nhac.run({ muc: ITEM.key }, make({ items: [], }))
  assert.match(r.text, /không còn trong bản tin/)
  const f = make(); f.state.status = 403
  assert.equal(code(await nhac.run({ muc: ITEM.key }, f)), undefined)
})

test('prepare accepts the ref that ban_tin_rui_ro printed for a key embedding a graph key', async () => {
  const { banTin } = await import('../tools/ekg.ts').then((m) => ({ banTin: m.ekgTools.find((t) => t.name === 'ban_tin_rui_ro')! }))
  const w = { key: 'warrantySoon:Record:thiet-bi:TB-991:2026-12-01', level: 'trung-binh', text: 'Bảo hành sắp hết', units: [] }
  const c = make({ items: [w] })
  const ref = /mục: (ref:[\w-]+)/.exec((await banTin.run({}, c)).text)![1]
  const r = await nhac.run({ muc: ref }, c)
  assert.deepEqual(c.the.lay('u1', code(r)!), { loai: 'nhac', key: w.key })
  assert.ok(!r.text.includes('TB-991'))
  assert.match((await nhac.run({ muc: 'ref:AAAAAAAAAAAAAAAAAAAAAA' }, c)).text, /không còn trong bản tin/)
})

test('xac_nhan posts the key and names who was reminded', async () => {
  const c = make()
  const r = await xac.run({ ma: code(await nhac.run({ muc: ITEM.key }, c)) }, c)
  assert.deepEqual(c.posts, [['/api/ban-tin/nhac', { key: ITEM.key }]])
  assert.ok(r.text.includes('Đã xếp hàng nhắc') && r.text.includes('Lan'))
})

test('xac_nhan refuses when the item is gone, and says so on a 409', async () => {
  const c = make()
  const ma = code(await nhac.run({ muc: ITEM.key }, c))
  c.state.items = []
  const r = await xac.run({ ma }, c)
  assert.match(r.text, /không còn trong bản tin/)
  assert.equal(c.posts.length, 0)
  const d = make({ post: { status: 409, body: { message: 'Chat chưa được bật' } } })
  const r2 = await xac.run({ ma: code(await nhac.run({ muc: ITEM.key }, d)) }, d)
  assert.equal(r2.text, 'Kênh chat đang tắt nên chưa nhắc được.')
})

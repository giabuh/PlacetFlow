// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { docSuyLuan, apBuoc, cotDoThi, viTri, NO_ANSWER } from '../suy-luan.js'
import { giuNhap, layNhap } from '../nhap.js'

const body = (...chunks) => new ReadableStream({ start(c) { for (const x of chunks) c.enqueue(new TextEncoder().encode(x)); c.close() } })

test('the stream is read across chunk borders: steps go out one by one, the answer ends it', async () => {
  const seen = []
  const out = await docSuyLuan({
    open: async () => body('event: buoc\ndata: {"ma":"hieu","trangThai":"da', 'ng"}\n\n: ping\n\nevent: buoc\ndata: {"ma":"hieu","trangThai":"xong"}\n\n',
      'event: ket-qua\ndata: {"answer":{"text":"ok"}}\n\n'),
    onBuoc: (e) => seen.push(`${e.ma}:${e.trangThai}`),
  })
  assert.deepEqual(seen, ['hieu:dang', 'hieu:xong'])
  assert.equal(out.answer.text, 'ok')
})

test('a loi event rejects with its message; a stream that ends without an answer rejects too', async () => {
  await assert.rejects(docSuyLuan({ open: async () => body('event: loi\ndata: {"message":"Đồ thị bận"}\n\n'), onBuoc() {} }), /Đồ thị bận/)
  await assert.rejects(docSuyLuan({ open: async () => body('event: buoc\ndata: {"ma":"x"}\n\n'), onBuoc() {} }), new RegExp(NO_ANSWER))
})

test('a step replaces its earlier state; the graph has one column per step that read something, a waiting dot for one running', () => {
  let list = []
  list = apBuoc(list, { ma: 'hieu', trangThai: 'xong', nut: [{ key: 'Unit:mkt', kind: 'Unit', nhan: 'Marketing' }] })
  list = apBuoc(list, { ma: 'buoc-1', trangThai: 'dang' })
  list = apBuoc(list, { ma: 'buoc-2', trangThai: 'dang' })
  list = apBuoc(list, { ma: 'buoc-1', trangThai: 'xong', nut: [{ key: 'Budget:mkt', kind: 'Budget', nhan: 'Ngân sách' }, { key: 'Unit:mkt', kind: 'Unit', nhan: 'Marketing' }] })
  assert.deepEqual(list.map((s) => `${s.ma}:${s.trangThai}`), ['hieu:xong', 'buoc-1:xong', 'buoc-2:dang'])
  const cols = cotDoThi(list)
  assert.deepEqual(cols.map((c) => [c.ma, c.cho, c.nut.map((n) => n.key)]), [['hieu', false, ['Unit:mkt']], ['buoc-1', false, ['Budget:mkt']], ['buoc-2', true, []]])
  const placed = viTri(cols)
  assert.deepEqual(placed.map((c) => c.x), [48, 320, 592])
  assert.deepEqual(viTri([{ ma: 'a', nut: [{ key: 'a' }, { key: 'b' }] }])[0].nut.map((n) => [n.x, n.y]), [[320, 62], [320, 108]])
})

test('the draft goes to the new-request page once, for its own process only', () => {
  const store = new Map()
  globalThis.sessionStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }
  try {
    giuNhap({ key: 'mua-sam', values: { title: 'Mua laptop' } }, 'Mua laptop 80 triệu')
    assert.equal(layNhap('cong-tac'), null)
    assert.deepEqual(layNhap('mua-sam'), { key: 'mua-sam', values: { title: 'Mua laptop' }, cau: 'Mua laptop 80 triệu' })
    assert.equal(layNhap('mua-sam'), null)
    globalThis.sessionStorage = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
    giuNhap({ key: 'x', values: {} }, 'y')
    assert.equal(layNhap('x'), null)
  } finally {
    delete globalThis.sessionStorage
  }
})

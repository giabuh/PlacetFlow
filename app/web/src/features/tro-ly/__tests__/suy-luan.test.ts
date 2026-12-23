// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { docSuyLuan, apBuoc, nutCua, tienDo, LOAI, NO_ANSWER, type SuyLuanStep } from '../suy-luan.ts'
import { giuNhap, layNhap } from '../nhap.ts'

const body = (...chunks: string[]) => new ReadableStream<Uint8Array>({ start(c) { for (const x of chunks) c.enqueue(new TextEncoder().encode(x)); c.close() } })

test('the stream is read across chunk borders: steps go out one by one, the answer ends it', async () => {
  const seen: string[] = []
  const out = await docSuyLuan<{ answer: { text: string } }>({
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

test('a step replaces its earlier state; a card shows at most three chips of what it found and counts the rest', () => {
  let list: SuyLuanStep[] = []
  list = apBuoc(list, { ma: 'hieu', loai: 'hieu', trangThai: 'xong' })
  list = apBuoc(list, { ma: 'buoc-1', loai: 'ngan_sach', trangThai: 'dang' })
  list = apBuoc(list, { ma: 'buoc-2', loai: 'tim_ho_so', trangThai: 'dang' })
  list = apBuoc(list, { ma: 'buoc-1', trangThai: 'xong', nut: [{ key: 'Budget:mkt', kind: 'Budget', nhan: 'Ngân sách' }] })
  assert.deepEqual(list.map((s) => `${s.ma}:${s.loai}:${s.trangThai}`), ['hieu:hieu:xong', 'buoc-1:ngan_sach:xong', 'buoc-2:tim_ho_so:dang'])
  const nut = ['a', 'b', 'c', 'd', 'e'].map((k) => ({ key: k, nhan: k.toUpperCase() }))
  assert.deepEqual(nutCua({ nut: [...nut, { key: 'x' }] }), { hien: nut.slice(0, 3), them: 2 })
  assert.deepEqual(nutCua({}), { hien: [], them: 0 })
  for (const tool of ['tim_ho_so', 'tong_hop', 'ly_do', 'ngan_sach', 'xem']) assert.ok(LOAI[tool], tool)
})

test('the draft goes to the new-request page once, for its own process only', () => {
  const store = new Map<string, string>()
  globalThis.sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) } as unknown as Storage
  try {
    giuNhap({ key: 'mua-sam', values: { title: 'Mua laptop' } }, 'Mua laptop 80 triệu', false, undefined)
    assert.equal(layNhap('cong-tac', undefined), null)
    assert.deepEqual(layNhap('mua-sam', undefined), { key: 'mua-sam', values: { title: 'Mua laptop' }, cau: 'Mua laptop 80 triệu' })
    assert.equal(layNhap('mua-sam', undefined), null)
    globalThis.sessionStorage = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } } as unknown as Storage
    giuNhap({ key: 'x', values: {} }, 'y', false, undefined)
    assert.equal(layNhap('x', undefined), null)
  } finally {
    delete (globalThis as { sessionStorage?: Storage }).sessionStorage
  }
})

test('the line runs to the first circle not done; the answer is the last circle and fills it all', () => {
  const list = [{ ma: 'hieu', trangThai: 'xong' }, { ma: 'buoc-1', trangThai: 'xong' }, { ma: 'buoc-2', trangThai: 'dang' }, { ma: 'buoc-3', trangThai: 'loi' }]
  const t = tienDo(list, false)
  assert.deepEqual(t.steps.map((s) => s.ma), ['hieu', 'buoc-1', 'buoc-2', 'buoc-3', 'ket-qua'])
  assert.deepEqual([t.reached, t.fill], [2, 50])
  const done = tienDo(list.map((s) => ({ ...s, trangThai: s.trangThai === 'dang' ? 'xong' : s.trangThai })), true)
  assert.deepEqual([done.reached, done.fill, done.steps.at(-1)!.trangThai], [4, 100, 'xong'])
  assert.deepEqual([tienDo([], false).fill, tienDo([], false).steps.length], [100, 1])
})

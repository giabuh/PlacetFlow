// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { CanvasGraph, StartNode } from '../../../../../server/canvas/types.ts'
import { apDeXuat, deXuatChu, deLaiNhapKhung, mucDuocSua } from '../de-xuat.ts'
import { readDraft, draftFits, draftKey } from '../../canvas/model/session.ts'
import { newGraph } from '../../canvas/model/blocks.ts'

const graph = (): CanvasGraph => {
  const g = newGraph({ managers: ['ban-giam-doc'] }) as CanvasGraph
  const start = g.nodes.find((n): n is StartNode => n.kind === 'start')!
  start.props.fields.push({ id: 'soTien', name: 'Số tiền', type: 'long', required: true }, { id: 'attachment', name: 'Tệp đính kèm', type: 'file', required: false })
  return g
}
const startOf = (g: CanvasGraph) => g.nodes.find((n): n is StartNode => n.kind === 'start')!.props.fields

test('an existing field becomes required with its hint; the graph given is not changed', () => {
  const g = graph()
  const out = apDeXuat(g, { loai: 'sua_muc', muc: 'attachment', ten: 'Tệp đính kèm', batBuoc: true, goiY: 'Kèm 2 báo giá' })!
  assert.deepEqual(startOf(out).at(-1), { id: 'attachment', name: 'Tệp đính kèm', type: 'file', required: true, hint: 'Kèm 2 báo giá' })
  assert.equal(mucDuocSua(out, { loai: 'sua_muc', muc: 'attachment', batBuoc: true }), 'attachment')
  assert.equal(startOf(g).at(-1)!.required, false)
  assert.equal(apDeXuat(g, { loai: 'sua_muc', muc: 'khong-co', batBuoc: true }), null)
})

test('a new field gets a fresh id; a second file field is refused', () => {
  const out = apDeXuat(graph(), { loai: 'muc_moi', ten: 'Mã báo giá', kieu: 'string', batBuoc: true, goiY: null })!
  const f = startOf(out).at(-1)!
  assert.deepEqual([f.name, f.type, f.required, 'hint' in f], ['Mã báo giá', 'string', true, false])
  assert.equal(mucDuocSua(out, { loai: 'muc_moi', ten: 'Mã báo giá', kieu: 'string', batBuoc: true }), f.id)
  assert.ok(!['title', 'soTien', 'attachment'].includes(f.id))
  assert.equal(apDeXuat(graph(), { loai: 'muc_moi', ten: 'Báo giá', kieu: 'file', batBuoc: true }), null)
})

test('the words of each kind of change', () => {
  assert.equal(deXuatChu({ loai: 'sua_muc', ten: 'Tệp đính kèm', batBuoc: true, goiY: 'Kèm 2 báo giá' }), 'Mục "Tệp đính kèm": bắt buộc điền, gợi ý "Kèm 2 báo giá".')
  assert.equal(deXuatChu({ loai: 'muc_moi', ten: 'Mã báo giá', kieu: 'string', batBuoc: true }), 'Thêm mục chữ "Mã báo giá", bắt buộc.')
  assert.match(deXuatChu({ loai: 'luat', luat: { category: { label: 'Thiết bị' }, amount: { min: 21000000 }, text: 'Thiếu báo giá' } }), /^Thêm dòng luật: Thiết bị từ 21.000.000 đ/)
})

test('the draft is one the canvas reads back as its own', () => {
  const store = new Map<string, string>()
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) }
  const g = apDeXuat(graph(), { loai: 'sua_muc', muc: 'attachment', batBuoc: true })
  assert.equal(deLaiNhapKhung(storage, { username: 'qt', key: 'mua-sam', graph: g, version: 3 }), true)
  const back = readDraft(storage, draftKey('qt', 'mua-sam', 'canvas'), { payloadKey: 'graph', fits: (d) => draftFits(d, { payloadKey: 'graph' }) }) as { baseVersion: number; graph: CanvasGraph }
  assert.equal(back.baseVersion, 3)
  assert.equal(startOf(back.graph).at(-1)!.required, true)
  assert.equal(deLaiNhapKhung({ setItem() { throw new Error('blocked') } }, { username: 'qt', key: 'k', graph: g, version: 1 }), false)
})

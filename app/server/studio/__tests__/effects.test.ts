// SPDX-License-Identifier: Apache-2.0
// What an application does without asking, as the installer, the Hub and the publish report say it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { CanvasNode } from '../../canvas/types.ts'
import { effectsOf, reviewPackage } from '../effects.ts'
import { plugins, purchase, registers } from '../fixtures/purchase.ts'
import { pack, type Package } from '../package.ts'
import { packages } from '../templates.ts'

const node = (kind: 'screening' | 'issue', name: string) => ({ ...purchase().nodes.find((n) => n.id === 'lookup1')!, id: kind + '1', name, kind }) as CanvasNode
const open = { ma: 'mua-hang', tienTo: 'A', gioMo: '07:30', gioDong: '17:00', tranTuXa: 100, xenKe: 2 }

test('an ordinary application names what it writes and what it sends out', () => {
  const p = pack(purchase(), { id: 'mua-hang', version: '1.0.0', registers, plugins }) as Package
  assert.deepEqual(reviewPackage(p).effects.map((e) => [e.code, e.ask, e.text]), [
    ['record', false, 'Mỗi hồ sơ được ghi vào sổ dữ liệu “Danh mục vật tư”.'],
    ['plugin', false, 'Bước “Kiểm tra mã số thuế” gửi dữ liệu của hồ sơ cho tiện ích “mst-check”. Tiện ích có thể gọi dịch vụ bên ngoài.'],
    ['writes', false, 'Bước “Ghi vào kho” thêm dòng vào “Nguồn dữ liệu 2”, ghi các cột ma_phieu, trang_thai, bo_phan.']])
  for (const x of packages) assert.deepEqual(reviewPackage(x).effects, [])
})

test('public access and deletion have to be agreed to, and nothing else', () => {
  const g = purchase()
  Object.assign(g.process, { starters: null, congKhai: open, luuTru: 30 })
  g.nodes.push(node('screening', 'Xem trước'), node('issue', ''))
  const all = effectsOf(g, { record: 'đơn' })
  assert.deepEqual(all.filter((e) => e.ask).map((e) => e.text), ['Người ngoài tổ chức tạo được đơn mà không cần đăng nhập, từ 07:30 đến 17:00.', 'Đơn đã kết thúc bị xóa hẳn sau 30 ngày và không khôi phục được.'])
  assert.deepEqual(all.filter((e) => !e.ask).map((e) => e.code), ['open-start', 'record', 'plugin', 'writes', 'ai', 'issues'])
  // An empty list is written as no list at all.
  g.process.starters = []
  assert.ok(effectsOf(g).some((e) => e.code === 'open-start'))
  assert.equal(all.at(-1)!.text, 'Một bước tự cấp văn bản.')
})

test('the key of an effect moves only when the effect does', () => {
  const keys = (edit: (g: ReturnType<typeof purchase>) => void = () => {}) => { const g = purchase(); g.process.luuTru = 30; edit(g); return effectsOf(g).map((e) => e.key) }
  const changed = (edit: Parameters<typeof keys>[0]) => { const before = keys(); return keys(edit).filter((k) => !before.includes(k)).map((k) => JSON.parse(k)[0]) }
  assert.deepEqual(changed((g) => { for (const n of g.nodes) n.name += ' 2' }), [])
  assert.deepEqual(changed((g) => { for (const n of g.nodes) if (n.kind === 'write') n.props = Object.fromEntries(Object.entries(n.props).reverse()) as typeof n.props }), [])
  assert.deepEqual(changed((g) => { g.process.luuTru = 7 }), ['deletes'])
  assert.deepEqual(changed((g) => { for (const n of g.nodes) if (n.kind === 'write') n.props.fields.pop() }), ['writes'])
  assert.deepEqual(changed((g) => { for (const n of g.nodes) if (n.kind === 'plugin') n.props.major = 2 }), ['plugin'])
})

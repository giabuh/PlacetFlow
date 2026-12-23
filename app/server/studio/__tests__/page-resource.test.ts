// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { flowOf, resolveApp } from '../app.ts'
import { placeLayout } from '../page-resource.ts'
import { resource } from '../resource.ts'
import { instantiate } from '../solution.ts'
import { templates } from '../templates.ts'
import { defaultWorkspace, isWorkspace, type Block } from '../workspace.ts'
import { board } from '../fixtures/layout.ts'

const flowFor = (id: string) => { const m = templates.find((t) => t.id === id)!; return flowOf(instantiate(m, 'a', 'b', m.steps.map(() => 'c'))) }
const placed = (r: ReturnType<typeof placeLayout>) => { assert.ok(r.ok); return r }
const refused = (blocks: unknown[], more: object = {}) => { try { resource({ ...board, blocks, ...more }); return '' } catch (e) { return (e as Error).message } }

test('a page layout is accepted without anything that belongs to one application', () => {
  assert.deepEqual(resource(board), board)
  const button = (action: object) => [{ id: 'b', type: 'button', title: 'Mở', action }]
  assert.match(refused([{ id: 'f', type: 'form' }]), /biểu mẫu/)
  assert.match(refused([{ id: 'r', type: 'register', register: '00000000-0000-4000-8000-000000000000' }]), /sổ dữ liệu/)
  assert.match(refused([{ id: 'r', type: 'records', stages: ['stage1'] }]), /bước/)
  assert.match(refused(button({ kind: 'start', workflow: 'khac', map: {} })), /quy trình khác/)
  assert.match(refused(button({ kind: 'page', page: 'bang-rieng' })), /trang riêng/)
  assert.match(refused([{ id: 't', type: 'text', text: 'Gọi 0912 345 678' }]), /số điện thoại/)
  assert.match(refused([{ id: 't', type: 'section', children: [{ id: 'f', type: 'form' }] }]), /biểu mẫu/)
  for (const more of [{ blocks: [] }, { use: 'home' }, { audience: ['ke-toan'] }, { title: 'x'.repeat(61) }, { blocks: [{ id: 'x', type: 'script' }] }]) assert.ok(refused(board.blocks, more), JSON.stringify(more))
})

test('an invalid setting names its block', () => {
  assert.equal(refused([{ id: 'ok', type: 'divider' }, { id: 'bang', type: 'records', scope: 'tat-ca' }]), 'Khối “bang”: thiết lập không hợp lệ.')
  assert.match(refused([{ id: 'a', type: 'divider' }, { id: 'a', type: 'divider' }]), /Kiểm tra tên trang/)
})

test('a shared page joins an application under new ids, as often as wanted', () => {
  const flow = flowFor('nhap-kho')
  const first = placed(placeLayout(flow, defaultWorkspace(), board))
  assert.deepEqual([first.page, first.missing], ['page', []])
  const second = placed(placeLayout(flow, first.workspace, board))
  assert.deepEqual(second.workspace.pages.map((p) => [p.id, p.title, p.audience]), [['page', 'Bảng theo dõi', []], ['page-2', 'Bảng theo dõi', []]])
  assert.deepEqual(first.blocks, ['text', 'columns', 'stats', 'chart', 'records', 'register', 'button', 'button-2'])
  // Only the register is left to choose.
  assert.deepEqual(resolveApp(flow, first.workspace).findings.map((f) => f.code), ['register-missing'])
  assert.deepEqual(defaultWorkspace().pages, [])
})

test('fields the workflow lacks are reported and stay for the repair', () => {
  const r = placed(placeLayout(flowFor('tuyen-dung'), defaultWorkspace(), board))
  assert.deepEqual([...r.missing].sort(), ['bin', 'quantity', 'sku'])
  assert.ok(isWorkspace(r.workspace))
})

test('a group of blocks goes into the page that is open, also a generated one', () => {
  const flow = flowFor('nhap-kho')
  const item = { ...board, use: 'blocks' as const, blocks: [{ id: 'stats', type: 'stats', title: 'Trong tháng' }] as Block[] }
  const r = placed(placeLayout(flow, defaultWorkspace(), item, { page: 'home', index: 1 }))
  assert.deepEqual(r.workspace.pages[0].blocks.map((b) => b.id), ['stats', 'stats-2', 'tasks', 'records'])
  assert.deepEqual(resolveApp(flow, r.workspace).findings, [])
  assert.equal(placeLayout(flow, defaultWorkspace(), item).ok, false)
  assert.equal(placeLayout(flow, defaultWorkspace(), item, { page: 'khong-co' }).ok, false)
  const many = { ...item, blocks: Array.from({ length: 58 }, (_, i) => ({ id: 'b' + i, type: 'divider' as const })) }
  assert.equal(placeLayout(flow, defaultWorkspace(), many, { page: 'home' }).ok, false)
})

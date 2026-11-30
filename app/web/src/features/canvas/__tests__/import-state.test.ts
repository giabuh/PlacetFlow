// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { choicesFor, mappingOf, labelOfKind, validKey, KIND_LABEL } from '../model/import-state.ts'
import type { CanvasGraph } from '../model/types.ts'

const catalog = {
  roles: [{ ma: 'nhan-vien', ten: 'Nhân viên' }, { ma: 'quan-tri-quy-trinh', ten: 'Quản trị' }, { ma: 'hanh-chinh', ten: 'Hành chính' }],
  sources: [{ view: 'ho_so', nhan: 'Hồ sơ nhân viên', cot: { ten: { nhan: 'Họ tên', kieu: 'text', thu_tu: 1 }, tuoi: { nhan: 'Tuổi', kieu: 'number', thu_tu: 2 }, tuoi2: { nhan: 'Tuổi 2', kieu: 'number', thu_tu: 3 } } }],
  templates: [{ code: 'phieu', label: 'Phiếu' }],
}
const graph = {
  lookups: [{ name: 'a', view: 'ho_so', column: 'ten' }],
  tables: [{ key: 't1', inputs: [{ var: 'a_old', type: 'number' }, { var: 'a_tuoi2', type: 'number' }] }],
} as unknown as CanvasGraph

test('choices per kind', () => {
  assert.deepEqual(choicesFor({ kind: 'group' }, graph, catalog).map((c) => c.value), ['nhan-vien', 'hanh-chinh'])
  assert.deepEqual(choicesFor({ kind: 'managers' }, graph, catalog).map((c) => c.value), ['nhan-vien', 'hanh-chinh'])
  assert.deepEqual(choicesFor({ kind: 'source' }, graph, catalog), [{ value: 'ho_so', label: 'Hồ sơ nhân viên' }])
  assert.deepEqual(choicesFor({ kind: 'template' }, graph, catalog), [{ value: 'phieu', label: 'Phiếu' }])
  assert.deepEqual(choicesFor({ kind: 'key' }, graph, catalog), [])
})

test('column choices: same kind as the use, not a name the table already has', () => {
  assert.deepEqual(choicesFor({ kind: 'column', value: 'old', lookup: 'a' }, graph, catalog), [{ value: 'tuoi', label: 'Tuổi' }])
  assert.deepEqual(choicesFor({ kind: 'column', value: 'old', lookup: 'zz' }, graph, catalog), [])
})

test('mappingOf keeps non-empty picks; key grammar; labels', () => {
  assert.deepEqual(mappingOf({ u1: 'x', u2: '', u3: undefined }), { u1: 'x' })
  assert.equal(validKey('nghi-phep'), true)
  assert.equal(validKey('Nghi'), false)
  assert.equal(validKey('a'.repeat(21)), false)
  assert.equal(KIND_LABEL.group, 'Vai trò')
  assert.match(labelOfKind('template'), /^Mẫu /)
  assert.match(labelOfKind('key'), /^Mã /)
})

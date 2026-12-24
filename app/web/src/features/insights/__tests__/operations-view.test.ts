// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hrefOf, progressPath, readView, standing, viewQuery } from '../operations-view.ts'

test('the address holds the filters, and what it cannot mean is left out', () => {
  assert.deepEqual(readView({ 'quy-trinh': 'a', buoc: 'b', loc: 'qua-han', trang: '3' }), { process: 'a', step: 'b', only: 'qua-han', page: 3 })
  assert.deepEqual(readView({ loc: 'x', trang: '-2' }), { process: '', step: '', only: '', page: 1 })
  assert.deepEqual(viewQuery(readView({ 'quy-trinh': 'a', trang: '1' })), { 'quy-trinh': 'a' })
  assert.equal(progressPath(readView({})), '/progress')
  assert.equal(progressPath(readView({ 'quy-trinh': 'a b', buoc: 's', loc: 'nguoi-gui', trang: '2' })), '/progress?quyTrinh=a+b&buoc=s&loc=nguoi-gui&trang=2')
})

test('a row opens the step when it waits for the reader, else the case they may read, and knows the way back', () => {
  assert.equal(hrefOf({ taskId: 't1', href: '#/ung-dung/a/ho-so/1' }), '#/viec/t1?tu=operations')
  assert.equal(hrefOf({ taskId: null, href: '#/ung-dung/a/ho-so/1' }), '#/ung-dung/a/ho-so/1?ve=operations')
  assert.equal(hrefOf({ taskId: null, href: '#/de-nghi/1' }), '#/de-nghi/1?tu=operations')
  assert.equal(hrefOf({ taskId: null, href: null }), undefined)
})

test('where a case stands: with a group by its name, with its sender, with nobody', () => {
  const roles = [{ ma: 'tp', ten: 'Trưởng phòng Kho' }]
  assert.equal(standing({ step: 'Duyệt', waitsFor: 'group', holders: ['tp'] }, roles), 'Đang ở bước “Duyệt” · Trưởng phòng Kho đang giữ')
  assert.equal(standing({ step: 'Duyệt', waitsFor: 'group', holders: [] }, roles), 'Đang ở bước “Duyệt”')
  assert.equal(standing({ step: 'Duyệt', waitsFor: 'group', holders: ['tp'] }, null), 'Đang ở bước “Duyệt”', 'no code before the names are there')
  assert.equal(standing({ step: 'Bổ sung', waitsFor: 'sender', holders: [] }, roles), 'Chờ người gửi làm bước “Bổ sung”')
  assert.equal(standing({ step: null, waitsFor: 'system', holders: [] }, roles), 'Hệ thống đang tự xử lý')
})

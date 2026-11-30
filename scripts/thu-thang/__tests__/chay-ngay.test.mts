// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { chooseTask, decisionOption, deviceValue, fillForm } from '../chay-ngay.mts'
import { mulberry32, tinyJpeg, tinyPng } from '../lib.mts'
import { deviceValue as serverDeviceValue } from '../../../app/server/requests/device.ts'

const upload = async (name: string) => `${randomUUID()}/${name}`
const ctx = () => ({ rng: mulberry32(1), user: 'nv.a', upload })

test('device values pass the same checks the server runs', async () => {
  for (const kind of ['photo', 'signature', 'location', 'scan']) {
    const raw = await deviceValue(kind, ctx())
    assert.ok(serverDeviceValue(kind, raw), kind)
  }
})

test('fillForm fills every writable field by type and leaves the skipped ones', async () => {
  const form = [{ id: 'title', type: 'string', writable: true }, { id: 'soTien', type: 'long', writable: true },
    { id: 'loai', type: 'enum', writable: true, enumValues: [{ id: 'a' }, { id: 'b' }] }, { id: 'anh', type: 'string', device: 'photo', writable: true },
    { id: 'decision', type: 'enum', writable: true, enumValues: [{ id: 'duyet' }] }, { id: 'readonly', type: 'string', writable: false }]
  const v = await fillForm(form, { title: 'Đã định' }, ctx(), ['decision'])
  assert.deepEqual(Object.keys(v).sort(), ['anh', 'loai', 'soTien', 'title'])
  assert.equal(v.title, 'Đã định')
  assert.ok(['a', 'b'].includes(v.loai as string))
})

test('chooseTask: oldest first, nth wraps, own requests and non-matching steps are left out', () => {
  const t = [{ id: 'c', createTime: '2026-01-03', processKey: 'mua-sam' }, { id: 'a', createTime: '2026-01-01', processKey: 'thanh-toan', name: 'Kế toán duyệt' },
    { id: 'b', createTime: '2026-01-02', processKey: 'nghi-phep', ownRequest: true }]
  assert.equal(chooseTask(t, { order: 'oldest', nth: 0 })!.id, 'a')
  assert.equal(chooseTask(t, { order: 'oldest', nth: 2 })!.id, 'a')
  assert.equal(chooseTask(t, { order: 'newest', nth: 0 })!.id, 'c')
  assert.equal(chooseTask(t, { order: 'oldest', match: 'thanh-toan|chi' })!.id, 'a')
  assert.equal(chooseTask(t, { match: 'khong-co' }), null)
  assert.equal(chooseTask([], {}), null)
})

test('decisionOption maps the action to the form option, or nothing', () => {
  const form = [{ id: 'decision', enumValues: [{ id: 'duyet' }, { id: 'tu-choi' }] }]
  assert.equal(decisionOption(form, 'approve')!.id, 'duyet')
  assert.equal(decisionOption(form, 'reject')!.id, 'tu-choi')
  assert.equal(decisionOption(form, 'request-change'), undefined)
  assert.equal(decisionOption([], 'approve'), undefined)
})

test('tiny image generators give a JPEG/PNG with a different body per note', () => {
  const a = tinyJpeg('x'), b = tinyJpeg('y')
  assert.equal(a.subarray(0, 2).toString('hex'), 'ffd8')
  assert.equal(a.subarray(-2).toString('hex'), 'ffd9')
  assert.notDeepEqual(a, b)
  assert.equal(tinyPng().subarray(1, 4).toString(), 'PNG')
})

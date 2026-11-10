// SPDX-License-Identifier: Apache-2.0
// The demo's "Phần mềm Phòng Mua hàng" (platform/node-red/flows.json), its function nodes run outside Node-RED: the CSV it
// serves, a signed change added, a bad signature refused, a change to a missing row answered 409.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import * as crypto from 'node:crypto'
import vm from 'node:vm'

const FLOWS = new URL('../../platform/node-red/flows.json', import.meta.url)
const skip = existsSync(FLOWS) ? false : 'platform/ is outside the Docker build context'
const flows = skip ? [] : JSON.parse(readFileSync(FLOWS, 'utf8'))
const fn = (name) => flows.find((n) => n.type === 'function' && n.name === name)
function run(name, msg, files) {
  const fs = { existsSync: (p) => p in files, readFileSync: (p) => files[p], writeFileSync: (p, s) => { files[p] = s }, mkdirSync() {} }
  const env = { get: (k) => ({ WEBHOOK_SECRET: 'khoa-bi-mat-16-ky-tu' })[k] }
  return vm.runInNewContext(`(function (msg) {\n${fn(name).func}\n})(msg)`, { msg, env, node: { warn() {}, error() {}, status() {} }, crypto, fs, Buffer, JSON, String })
}
const CSV = '/data/du-lieu/nha-cung-cap.csv'
const sign = (body) => 'sha256=' + crypto.createHmac('sha256', 'khoa-bi-mat-16-ky-tu').update(body).digest('hex')
const change = (thaoTac, giaTri) => JSON.stringify({ id: 'PT-000001', event: 'phieu.thay-doi', data: { nguon: 'ngoai_nha_cung_cap', thaoTac,
  khoa: { cot: 'ma_so_thue', giaTri }, truong: [{ cot: 'ten_nha_cung_cap', cu: null, moi: 'An Phát' }, { cot: 'so_tai_khoan', cu: null, moi: '0071000123456' }] } })
const post = (body, sig, files) => run('Nhận thay đổi', { req: { headers: { 'x-dxos-signature': sig } }, payload: JSON.parse(body) }, files)

test('both function nodes load crypto and fs the way Node-RED gives modules to a function', { skip }, () => {
  for (const name of ['Danh sách nhà cung cấp', 'Nhận thay đổi']) assert.deepEqual(fn(name).libs.map((l) => l.var).sort(), ['crypto', 'fs'])
})

test('the list starts with two sample suppliers and is served as CSV', { skip }, () => {
  const out = run('Danh sách nhà cung cấp', { req: {} }, {})
  assert.equal(out.statusCode, 200)
  assert.match(out.payload, /^Mã số thuế,Tên nhà cung cấp,Số tài khoản,Ngân hàng\n0310000001,/)
})

test('a signed change adds the row, then edits it; a bad signature is 401; changing a missing row is 409 with a message', { skip }, () => {
  const files = {}
  const body = change('them', '0310000003')
  assert.equal(post(body, sign(body), files).statusCode, 503, 'no list yet: try again later')
  run('Danh sách nhà cung cấp', { req: {} }, files)
  const ok = post(body, sign(body), files)
  assert.deepEqual([ok.statusCode, ok.payload.phieu], [200, 'PT-000001'])
  assert.match(files[CSV], /\n0310000003,An Phát,0071000123456,\n$/)
  const edit = change('sua', '0310000001')
  assert.equal(post(edit, sign(edit), files).statusCode, 200)
  assert.match(files[CSV], /\n0310000001,An Phát,0071000123456,Vietcombank\n/)
  assert.equal(post(body, 'sha256=00', files).statusCode, 401)
  const missing = change('sua', '0399999999')
  const no = post(missing, sign(missing), files)
  assert.deepEqual([no.statusCode, no.payload], [409, 'Không thấy nhà cung cấp có ma_so_thue = 0399999999'])
})

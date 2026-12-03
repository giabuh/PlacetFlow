// SPDX-License-Identifier: Apache-2.0
// The demo's "Phần mềm Phòng Mua hàng" (platform/node-red/flows.json), its function nodes run outside Node-RED: the CSV it
// serves, a signed change added, a bad signature refused, a change to a missing row answered 409; the conflict its list plants.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import * as crypto from 'node:crypto'
import vm from 'node:vm'
import { EKG_SOURCES, VENDORS, PAYEES } from '../data/doanh-nghiep/seed.mts'
import { REGISTRATION } from '../server/ekg/demo-mua-hang.ts'
import { parseCsv } from '../server/ekg/nguon-ngoai.ts'
import { qualityOf } from '../server/ekg/quality.ts'
import type { QualityItem, RegistryEntry } from '../server/ekg/types.ts'

type FlowNode = {
  id: string
  type: string
  name?: string
  z?: string
  method?: string
  url?: string
  func?: string
  libs?: Array<{ var: string }>
  wires?: string[][]
}

type NodeRedOut<T = string> = {
  statusCode: number
  payload: T
  headers: Record<string, string>
}

const FLOWS = new URL('../../platform/node-red/flows.json', import.meta.url)
const skip = existsSync(FLOWS) ? false : 'platform/ is outside the Docker build context'
const flows: FlowNode[] = skip ? [] : JSON.parse(readFileSync(FLOWS, 'utf8'))
const fn = (name: string): FlowNode => flows.find((n) => n.type === 'function' && n.name === name)!
function run<T = string>(name: string, msg: Record<string, unknown>, files: Record<string, string>, now = Date.now()): NodeRedOut<T> {
  const fs = { existsSync: (p: string) => p in files, readFileSync: (p: string) => files[p], writeFileSync: (p: string, s: string) => { files[p] = s }, mkdirSync() {} }
  const env = { get: (k: string) => ({ WEBHOOK_SECRET: 'khoa-bi-mat-16-ky-tu' })[k as 'WEBHOOK_SECRET'] }
  const FakeDate = Object.assign(function (...a: [string | number | Date] | []) { return a.length ? new Date(...a as [number]) : new Date(now) }, { now: () => now, UTC: Date.UTC })
  return vm.runInNewContext(`(function (msg) {\n${fn(name).func}\n})(msg)`, { msg, env, node: { warn() {}, error() {}, status() {} }, crypto, fs, Buffer, JSON, String, Date: FakeDate }) as NodeRedOut<T>
}
const CSV = '/data/du-lieu/nha-cung-cap.csv'
const sign = (body: string): string => 'sha256=' + crypto.createHmac('sha256', 'khoa-bi-mat-16-ky-tu').update(body).digest('hex')
const change = (thaoTac: string, giaTri: string): string => JSON.stringify({ id: 'PT-000001', event: 'phieu.thay-doi', data: { nguon: 'ngoai_nha_cung_cap', thaoTac,
  khoa: { cot: 'ma_so_thue', giaTri }, truong: [{ cot: 'ten_nha_cung_cap', cu: null, moi: 'An Phát' }, { cot: 'so_tai_khoan', cu: null, moi: '0071000123456' }] } })
const post = <T = string>(body: string, sig: string, files: Record<string, string>, now?: number): NodeRedOut<T> => run<T>('Nhận thay đổi', { req: { headers: { 'x-placetflow-signature': sig } }, payload: JSON.parse(body) }, files, now)

test('both function nodes load crypto and fs the way Node-RED gives modules to a function', { skip }, () => {
  for (const name of ['Danh sách nhà cung cấp', 'Nhận thay đổi']) assert.deepEqual(fn(name).libs!.map((l) => l.var).sort(), ['crypto', 'fs'])
})

test('the list starts with three sample suppliers and is served as CSV', { skip }, () => {
  const out = run('Danh sách nhà cung cấp', { req: {} }, {})
  assert.equal(out.statusCode, 200)
  assert.match(out.payload, /^Mã số thuế,Tên nhà cung cấp,Số tài khoản,Ngân hàng\n0310000001,/)
})

test('a signed change adds the row, then edits it; a bad signature is 401; changing a missing row is 409 with a message', { skip }, () => {
  const files: Record<string, string> = {}
  const body = change('them', '0310000003')
  assert.equal(post(body, sign(body), files).statusCode, 503, 'no list yet: try again later')
  run('Danh sách nhà cung cấp', { req: {} }, files)
  const ok = post<{ phieu: string }>(body, sign(body), files)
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

test('read as the demo registers it, the first list has one conflict for Phòng Mua hàng: Hòa Bình’s bank account, its database the master', { skip }, () => {
  const { columns, rows } = parseCsv(run('Danh sách nhà cung cấp', { req: {} }, {}).payload)
  const view = (r: string[]) => Object.fromEntries(columns.map((c, i) => [c.name, r[i]]))
  const registry = [...EKG_SOURCES.filter((e) => e.thuc_the === 'Vendor'), REGISTRATION as RegistryEntry]
  const records = { mh_ncc: VENDORS, kt_doi_tuong: PAYEES, ngoai_nha_cung_cap: rows.map(view) }
  const mine = qualityOf({ registry, records }).filter((i): i is Extract<QualityItem, { loai: 'xung-dot' }> => i.loai === 'xung-dot' && i.don_vi === 'mh')
  assert.deepEqual(mine.map((c) => [c.doi_tuong, c.noi_dung.concept, c.noi_dung.master!.view, c.noi_dung.deviating!.view]),
    [['Vendor:mst:9900100005', 'bankAccount', 'mh_ncc', 'ngoai_nha_cung_cap']])
  assert.equal(mine[0].noi_dung.title, 'Dữ liệu lệch: Số tài khoản của Vận tải Hòa Bình (mẫu)')
})

test('GET /mua-hang serves an auto-refreshing HTML table in UTC+7, escapes every cell, shows empty state, and highlights rows changed within 60s', { skip }, () => {
  const httpIn = flows.find((n) => n.type === 'http in' && n.z === 'mua-hang-tab' && n.method === 'get' && n.url === '/mua-hang')!
  assert.ok(httpIn, 'GET /mua-hang route exists in Phần mềm Phòng Mua hàng tab')
  const pageNode = fn('Xem danh sách nhà cung cấp')
  assert.ok(pageNode && httpIn.wires![0].includes(pageNode.id))
  assert.deepEqual(pageNode.libs!.map((l) => l.var), ['fs'])

  const t0 = Date.UTC(2026, 10, 11, 20, 5, 9) // 03:05:09 12/11/2026 in UTC+7
  const empty = run('Xem danh sách nhà cung cấp', { req: {} }, {}, t0)
  assert.equal(empty.statusCode, 200)
  assert.match(empty.headers['Content-Type'], /^text\/html;\s*charset=utf-8$/i)
  assert.match(empty.payload, /<meta http-equiv="refresh" content="5">/)
  assert.doesNotMatch(empty.payload, /https?:\/\//, 'no external asset loaded')
  assert.match(empty.payload, /Phần mềm Phòng Mua hàng \(mô phỏng\) — Danh sách nhà cung cấp/)
  assert.match(empty.payload, /Cập nhật lúc 03:05:09 12\/11\/2026/)
  assert.match(empty.payload, /Chưa có danh sách/)
  assert.match(empty.payload, /Trang này đóng vai phần mềm riêng của phòng; PlacetFlow đọc danh sách qua \/mua-hang\/nha-cung-cap\.csv và gửi phiếu thay đổi tới \/mua-hang\/thay-doi/)
  assert.match(run('Xem danh sách nhà cung cấp', { req: {} }, { [CSV]: 'Mã số thuế,Tên nhà cung cấp,Số tài khoản,Ngân hàng\n' }, t0).payload, /Chưa có danh sách/)

  const files: Record<string, string> = {}
  run('Danh sách nhà cung cấp', { req: {} }, files, t0)
  const evil = JSON.stringify({ id: 'PT-000002', event: 'phieu.thay-doi', data: { nguon: 'ngoai_nha_cung_cap', thaoTac: 'them',
    khoa: { cot: 'ma_so_thue', giaTri: '0310000999' },
    truong: [{ cot: 'ten_nha_cung_cap', cu: null, moi: 'CTY <script>alert(1)</script> & "Co"' }, { cot: 'so_tai_khoan', cu: null, moi: '0071999' }, { cot: 'ngan_hang', cu: null, moi: 'Ngân hàng TMCP Ngoại thương Việt Nam' }] } })
  assert.equal(post(evil, sign(evil), files, t0).statusCode, 200)

  const recent = run('Xem danh sách nhà cung cấp', { req: {} }, files, t0 + 30_000)
  for (const col of ['Mã số thuế', 'Tên', 'Số tài khoản', 'Ngân hàng']) assert.match(recent.payload, new RegExp(`<th[^>]*>${col}</th>`))
  assert.doesNotMatch(recent.payload, /<script>/)
  assert.match(recent.payload, /CTY &lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; &quot;Co&quot;/)
  assert.match(recent.payload, /Ngân hàng TMCP Ngoại thương Việt Nam/, 'full bank name without truncation')
  assert.match(recent.payload, /Dòng tô màu: vừa thay đổi trong 1 phút qua/)
  assert.match(recent.payload, /<tr class="vua-doi"><td[^>]*>0310000999<\/td>/)
  assert.doesNotMatch(recent.payload, /<tr class="vua-doi"><td[^>]*>0310000001<\/td>/)

  const expired = run('Xem danh sách nhà cung cấp', { req: {} }, files, t0 + 61_000)
  assert.doesNotMatch(expired.payload, /<tr class="vua-doi">/, 'highlight clears after 60s')
})

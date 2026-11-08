// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { HttpError } from '../../errors.js'
import { LIMITS, blockedAddress, columnNames, createNguonNgoai, fetchCsv, guardedLookup, parseCsv, slugOf } from '../nguon-ngoai.js'

test('column names: folded to what SQL accepts, each once, never empty or starting with a digit', () => {
  assert.deepEqual(columnNames(['Biển số', 'Biển số', '2024', '', 'Đơn vị (mã)', 'x'.repeat(60)]),
    ['bien_so', 'bien_so_2', 'c_2024', 'cot_4', 'don_vi_ma', 'x'.repeat(40)])
  assert.equal(slugOf('Danh sách xe Đội 1'), 'danh_sach_xe_doi_1')
  assert.equal(slugOf('2025'), 'nguon_2025')
  assert.equal(slugOf('***'), 'nguon')
})

test('parseCsv: header and rows, Excel\'s ";" and BOM, blank lines skipped, the limits and a non-UTF-8 file refused', () => {
  assert.deepEqual(parseCsv('﻿Biển số;Hãng\r\n51A-1;"Hino; Nhật"\r\n\r\n51A-2;Isuzu;thừa\n'), {
    columns: [{ name: 'bien_so', label: 'Biển số' }, { name: 'hang', label: 'Hãng' }],
    rows: [['51A-1', 'Hino; Nhật'], ['51A-2', 'Isuzu']] })
  const refused = (text, re) => assert.throws(() => parseCsv(text), (e) => e instanceof HttpError && e.status === 400 && re.test(e.message))
  refused('', /rỗng/)
  refused('a�b\n1', /UTF-8/)
  refused(Array.from({ length: 41 }, (_, i) => `c${i}`).join(','), /41 cột/)
  refused(`a\n${'1\n'.repeat(LIMITS.rows + 1)}`, /5001 dòng/)
})

test('blocked addresses: loopback, private, link-local, this network, and IPv6 forms that reach them', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.18.0.5', '192.168.1.1', '169.254.169.254', '0.0.0.0', '100.64.0.1', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '64:ff9b::a00:1']) {
    assert.equal(blockedAddress(ip), true, ip)
  }
  for (const ip of ['185.199.108.133', '8.8.8.8', '2606:50c0:8000::154']) assert.equal(blockedAddress(ip), false, ip)
})

test('the guarded lookup refuses a name with any internal address, and answers net in either form', async () => {
  const dnsOf = (addresses) => (_h, _o, cb) => cb(null, addresses)
  const ask = (lookup, options) => new Promise((resolve) => guardedLookup(lookup)('x.example', options, (...args) => resolve(args)))
  const [err] = await ask(dnsOf([{ address: '93.184.216.34', family: 4 }, { address: '10.0.0.5', family: 4 }]), {})
  assert.equal(err.code, 'EBLOCKED')
  assert.deepEqual(await ask(dnsOf([{ address: '93.184.216.34', family: 4 }]), {}), [null, '93.184.216.34', 4])
  assert.deepEqual(await ask(dnsOf([{ address: '93.184.216.34', family: 4 }]), { all: true }), [null, [{ address: '93.184.216.34', family: 4 }]])
})

// A fake https.request: answers `status` with `body`, records the options.
function server(status, body = '') {
  const seen = []
  const request = (url, opts, cb) => {
    seen.push({ url: String(url), opts })
    const req = new EventEmitter()
    req.destroy = () => { req.destroyed = true }
    req.end = () => setImmediate(() => cb(Object.assign(Readable.from([Buffer.from(body)]), { statusCode: status })))
    return req
  }
  return { seen, request }
}

test('fetchCsv: HTTPS only, no internal address in the link, the token as Bearer, the lookup guarded; a redirect and a big file refused', async () => {
  const rejects = (p, re) => assert.rejects(p, (e) => e instanceof HttpError && re.test(e.message))
  await rejects(fetchCsv('http://a.example/x.csv'), /HTTPS/)
  await rejects(fetchCsv('không phải link'), /không hợp lệ/)
  await rejects(fetchCsv('https://127.0.0.1/x.csv'), /mạng nội bộ/)
  await rejects(fetchCsv('https://[::1]/x.csv'), /mạng nội bộ/)

  const ok = server(200, 'a,b\n1,2\n')
  assert.equal(await fetchCsv('https://a.example/x.csv', { token: 'tk', request: ok.request }), 'a,b\n1,2\n')
  assert.equal(ok.seen[0].opts.headers.Authorization, 'Bearer tk')
  assert.equal(typeof ok.seen[0].opts.lookup, 'function', 'the connection resolves through the guarded lookup')

  await rejects(fetchCsv('https://a.example/x.csv', { request: server(302).request }), /chuyển hướng/)
  await rejects(fetchCsv('https://a.example/x.csv', { request: server(404).request }), /mã 404/)
  await rejects(fetchCsv('https://a.example/x.csv', { request: server(200, 'x'.repeat(LIMITS.bytes + 1)).request }), /2 MB/)
})

// A fake gateway with the config table and the load function.
function platform() {
  const db = { configs: [], loads: [], patches: [] }
  const gw = async (_svc, path, opts = {}) => {
    if (path.startsWith('/data/nguon_ngoai?slug=eq.') && opts.method === 'PATCH') { db.patches.push(opts.body); return null }
    if (path.startsWith('/data/nguon_ngoai?slug=eq.')) {
      const slug = decodeURIComponent(path.split('slug=eq.')[1].split('&')[0])
      return db.configs.filter((c) => c.slug === slug)
    }
    if (path === '/data/nguon_ngoai' && opts.method === 'POST') { db.configs.push(opts.body); return null }
    if (path === '/data/rpc/nguon_ngoai_nap') { db.loads.push(opts.body.p); return opts.body.p.dong.length }
    throw new Error(`unexpected ${path}`)
  }
  return { db, gw }
}
const user = { username: 'qt.hethong' }

test('add reads the link once, loads it and keeps the link; a link that cannot be read or a name taken keeps nothing', async () => {
  const { db, gw } = platform()
  let answer = 'Biển số,Hãng\n51A-1,Hino\n'
  const read = async (url, { token }) => { db.read = { url, token }; if (answer instanceof Error) throw answer; return answer }
  const n = createNguonNgoai({ gw, bffToken: async () => 'svc', read, now: () => Date.parse('2026-11-08T03:00:00Z'), log: { warn() {} } })
  assert.deepEqual(await n.add({ ten: ' Danh sách xe ', phong_ban: 'Đội xe', url: 'https://a.example/xe.csv', token: 'tk' }, user),
    { slug: 'danh_sach_xe', view: 'ngoai_danh_sach_xe', rows: 1 })
  assert.deepEqual(db.loads[0], { slug: 'danh_sach_xe', ten: 'Danh sách xe', phong_ban: 'Đội xe', cot: ['bien_so', 'hang'], nhan_cot: ['Biển số', 'Hãng'], dong: [['51A-1', 'Hino']] })
  assert.deepEqual(db.configs[0], { ten: 'Danh sách xe', phong_ban: 'Đội xe', url: 'https://a.example/xe.csv', token: 'tk', slug: 'danh_sach_xe',
    doc_luc: '2026-11-08T03:00:00.000Z', so_dong: 1, tao_boi: 'qt.hethong' })

  await assert.rejects(n.add({ ten: 'Danh sách xe', phong_ban: 'Đội xe', url: 'https://a.example/xe.csv' }, user), (e) => e.status === 409)
  answer = new HttpError(400, 'Máy chủ của link trả mã 404')
  await assert.rejects(n.add({ ten: 'Khác', phong_ban: 'Đội xe', url: 'https://a.example/y.csv' }, user), /404/)
  assert.equal(db.configs.length, 1)
  await assert.rejects(n.add({ ten: '', phong_ban: 'Đội xe', url: 'https://a' }, user), /Tên nguồn/)
  await assert.rejects(n.add({ ten: 'X', phong_ban: 'Y', url: 'https://a', token: 'a b' }, user), /Token/)
})

test('refresh loads again and clears the error; a failed read keeps the data and records the error', async () => {
  const { db, gw } = platform()
  db.configs.push({ slug: 'doi_xe', ten: 'Xe', phong_ban: 'Đội xe', url: 'https://a.example/xe.csv', token: null })
  let answer = 'a\n1\n2\n'
  let touched = 0
  const n = createNguonNgoai({ gw, bffToken: async () => 'svc', read: async () => { if (answer instanceof Error) throw answer; return answer },
    touch: () => touched++, now: () => Date.parse('2026-11-08T03:30:00Z'), log: { warn() {} } })
  assert.deepEqual(await n.refresh('doi_xe'), { slug: 'doi_xe', rows: 2, error: null })
  assert.deepEqual(db.patches[0], { doc_luc: '2026-11-08T03:30:00.000Z', so_dong: 2, loi: null, loi_luc: null })
  assert.equal(touched, 1)
  answer = new HttpError(400, 'Quá 10 giây chưa đọc xong link')
  assert.deepEqual(await n.refresh('doi_xe'), { slug: 'doi_xe', rows: null, error: 'Quá 10 giây chưa đọc xong link' })
  assert.deepEqual(db.patches[1], { loi: 'Quá 10 giây chưa đọc xong link', loi_luc: '2026-11-08T03:30:00.000Z' })
  assert.equal(db.loads.length, 1, 'nothing loaded: the last data stays')
  await assert.rejects(n.refresh('khong_co'), (e) => e.status === 404)
})

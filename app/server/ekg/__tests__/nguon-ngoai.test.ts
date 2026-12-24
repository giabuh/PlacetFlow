// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { HttpError } from '../../errors.ts'
import { LIMITS, blockedAddress, columnNames, createNguonNgoai, fetchCsv, guardedLookup, parseCsv, slugOf } from '../nguon-ngoai.ts'
import type { FetchCsvOptions, LookupFn } from '../nguon-ngoai.ts'
import type { GwOptions } from '../../infra/platform.ts'
import type { ErrorWithDetail, GwFn } from '../types.ts'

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
  const refused = (text: string, re: RegExp) => assert.throws(() => parseCsv(text), (e: unknown) => e instanceof HttpError && e.status === 400 && re.test(e.message))
  refused('', /rỗng/)
  refused('a�b\n1', /UTF-8/)
  refused(Array.from({ length: 41 }, (_, i) => `c${i}`).join(','), /41 cột/)
  refused(`a\n${'1\n'.repeat(LIMITS.rows + 1)}`, /5001 dòng/)
})

test('blocked addresses: loopback, private, link-local, this network, and IPv6 forms that reach them', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.18.0.5', '192.168.1.1', '169.254.169.254', '0.0.0.0', '100.64.0.1', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '64:ff9b::a00:1', '2002:a9fe:a9fe::1']) {
    assert.equal(blockedAddress(ip), true, ip)
  }
  for (const ip of ['185.199.108.133', '8.8.8.8', '2606:50c0:8000::154']) assert.equal(blockedAddress(ip), false, ip)
})

test('the guarded lookup refuses a name with any internal address, and answers net in either form', async () => {
  const dnsOf = (addresses: Array<{ address: string; family: number }>): LookupFn => (_h, _o, cb) => cb(null, addresses)
  const ask = (lookup: LookupFn, options: { all?: boolean }) => new Promise<unknown[]>((resolve) => guardedLookup(lookup)('x.example', options, (...args: unknown[]) => resolve(args)))
  const [err] = await ask(dnsOf([{ address: '93.184.216.34', family: 4 }, { address: '10.0.0.5', family: 4 }]), {}) as [ErrorWithDetail]
  assert.equal(err.code, 'EBLOCKED')
  assert.deepEqual(await ask(dnsOf([{ address: '93.184.216.34', family: 4 }]), {}), [null, '93.184.216.34', 4])
  assert.deepEqual(await ask(dnsOf([{ address: '93.184.216.34', family: 4 }]), { all: true }), [null, [{ address: '93.184.216.34', family: 4 }]])
})

type FakeReq = EventEmitter & { destroy: () => void; destroyed?: boolean; end: () => void }
type SeenReq = { url: string; opts: { headers: Record<string, string>; lookup?: unknown } }

// A fake https.request: answers `status` with `body`, records the options.
function server(status: number, body = ''): { seen: SeenReq[]; request: NonNullable<FetchCsvOptions['request']> } {
  const seen: SeenReq[] = []
  const request = (url: unknown, opts: SeenReq['opts'], cb: (res: Readable & { statusCode: number }) => void): FakeReq => {
    seen.push({ url: String(url), opts })
    const req = new EventEmitter() as FakeReq
    req.destroy = () => { req.destroyed = true }
    req.end = () => setImmediate(() => cb(Object.assign(Readable.from([Buffer.from(body)]), { statusCode: status })))
    return req
  }
  return { seen, request } as { seen: SeenReq[]; request: NonNullable<FetchCsvOptions['request']> }
}

test('fetchCsv: HTTPS only, no internal address in the link, the token as Bearer, the lookup guarded; a redirect and a big file refused', async () => {
  const rejects = (p: Promise<unknown>, re: RegExp) => assert.rejects(p, (e: unknown) => e instanceof HttpError && re.test(e.message))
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

test('the Node-RED demo link is read over HTTP only with DEMO=1, and only that host and port, without the internal-address guard', async () => {
  const ok = server(200, 'Mã số thuế,Tên nhà cung cấp\n0310000001,Ánh Dương\n')
  const url = 'http://nodered:1880/mua-hang/nha-cung-cap.csv'
  assert.match(await fetchCsv(url, { request: ok.request, env: { DEMO: '1' } }), /0310000001/)
  assert.equal(ok.seen[0].opts.lookup, undefined)
  const refused = (p: Promise<unknown>) => assert.rejects(p, (e: unknown) => e instanceof HttpError && e.status === 400)
  await refused(fetchCsv(url, { request: ok.request, env: {} }))
  await refused(fetchCsv('http://nodered:8080/x.csv', { request: ok.request, env: { DEMO: '1' } }))
  await refused(fetchCsv('http://evil.example/x.csv', { request: ok.request, env: { DEMO: '1' } }))
  assert.equal(ok.seen.length, 1)
})

test('adding the Node-RED link: the service passes its env to the reader, so it works with DEMO=1 and is refused without', async () => {
  const url = 'http://nodered:1880/mua-hang/nha-cung-cap.csv'
  const make = (env: NodeJS.ProcessEnv) => createNguonNgoai({ gw: platform().gw, bffToken: async () => 'svc', env, log: { warn() {} } })
  await assert.rejects(make({}).add({ ten: 'Nhà cung cấp', phong_ban: 'Phòng Mua hàng', url }, user), /HTTPS/)
  // With DEMO=1 the read goes out (no Node-RED here), so the refusal is no longer about HTTPS.
  await assert.rejects(make({ DEMO: '1' }).add({ ten: 'Nhà cung cấp', phong_ban: 'Phòng Mua hàng', url }, user), (e: Error) => !/HTTPS/.test(e.message))
})

// A fake gateway with the config table and the load function.
function platform() {
  const db: {
    configs: Array<Record<string, unknown>>
    loads: Array<Record<string, unknown>>
    patches: Array<Record<string, unknown>>
    regPath?: string
    registered?: Record<string, unknown>
    read?: { url: string; token: string | null | undefined }
  } = { configs: [], loads: [], patches: [] }
  const gw: GwFn = async (_svc, path, opts: GwOptions = {}) => {
    if (path.startsWith('/data/nguon_ngoai?slug=eq.') && opts.method === 'PATCH') { db.patches.push(opts.body as Record<string, unknown>); return null }
    if (path.startsWith('/data/nguon_ngoai?slug=eq.')) {
      const slug = decodeURIComponent(path.split('slug=eq.')[1].split('&')[0])
      return db.configs.filter((c) => c.slug === slug)
    }
    if (path === '/data/nguon_ngoai' && opts.method === 'POST') { db.configs.push(opts.body as Record<string, unknown>); return null }
    if (path === '/data/rpc/nguon_ngoai_nap') { db.loads.push((opts.body as { p: Record<string, unknown> }).p); return (opts.body as { p: { dong: unknown[] } }).p.dong.length }
    if (path.startsWith('/data/ekg_nguon?')) { db.regPath = path; return db.registered ? [db.registered] : [] }
    throw new Error(`unexpected ${path}`)
  }
  return { db, gw }
}
const user = { username: 'qt.hethong' }

test('add reads the link once, loads it and keeps the link; a link that cannot be read or a name taken keeps nothing', async () => {
  const { db, gw } = platform()
  let answer: string | Error = 'Biển số,Hãng\n51A-1,Hino\n'
  const read = async (url: string, { token }: { token?: string | null }) => { db.read = { url, token }; if (answer instanceof Error) throw answer; return answer }
  const n = createNguonNgoai({ gw, bffToken: async () => 'svc', read, now: () => Date.parse('2026-11-08T03:00:00Z'), log: { warn() {} } })
  assert.deepEqual(await n.add({ ten: ' Danh sách xe ', phong_ban: 'Đội xe', url: 'https://a.example/xe.csv', token: 'tk' }, user),
    { slug: 'danh_sach_xe', view: 'ngoai_danh_sach_xe', rows: 1 })
  assert.deepEqual(db.loads[0], { slug: 'danh_sach_xe', ten: 'Danh sách xe', phong_ban: 'Đội xe', cot: ['bien_so', 'hang'], nhan_cot: ['Biển số', 'Hãng'], dong: [['51A-1', 'Hino']] })
  assert.deepEqual(db.configs[0], { ten: 'Danh sách xe', phong_ban: 'Đội xe', url: 'https://a.example/xe.csv', token: 'tk', slug: 'danh_sach_xe',
    doc_luc: '2026-11-08T03:00:00.000Z', so_dong: 1, tao_boi: 'qt.hethong' })

  await assert.rejects(n.add({ ten: 'Danh sách xe', phong_ban: 'Đội xe', url: 'https://a.example/xe.csv' }, user), (e: ErrorWithDetail) => e.status === 409)
  answer = new HttpError(400, 'Máy chủ của link trả mã 404')
  await assert.rejects(n.add({ ten: 'Khác', phong_ban: 'Đội xe', url: 'https://a.example/y.csv' }, user), /404/)
  assert.equal(db.configs.length, 1)
  await assert.rejects(n.add({ ten: '', phong_ban: 'Đội xe', url: 'https://a' }, user), /Tên nguồn/)
  await assert.rejects(n.add({ ten: 'X', phong_ban: 'Y', url: 'https://a', token: 'a b' }, user), /Token/)
})

test('add tells the catalog a source is not personal only when ca_nhan is false, and keeps an explicit slug', async () => {
  const { db, gw } = platform()
  const n = createNguonNgoai({ gw, bffToken: async () => 'svc', read: async () => 'Mã số thuế\n0310000001\n', log: { warn() {} } })
  const out = await n.add({ slug: 'nha_cung_cap', ten: 'Nhà cung cấp (phần mềm Mua hàng)', phong_ban: 'Phòng Mua hàng', url: 'https://a.example/ncc.csv', ca_nhan: false }, user)
  assert.deepEqual(out, { slug: 'nha_cung_cap', view: 'ngoai_nha_cung_cap', rows: 1 })
  await n.add({ ten: 'Khách', phong_ban: 'Phòng Kinh doanh', url: 'https://a.example/kh.csv', ca_nhan: 'false' }, user)
  assert.deepEqual(db.loads.map((p) => p.ca_nhan), [false, undefined])
  assert.equal('ca_nhan' in db.configs[0], false, 'the link row has no such column')
})

test('refresh loads again and clears the error; a failed read keeps the data and records the error', async () => {
  const { db, gw } = platform()
  db.configs.push({ slug: 'doi_xe', ten: 'Xe', phong_ban: 'Đội xe', url: 'https://a.example/xe.csv', token: null })
  let answer: string | Error = 'a\n1\n2\n'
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
  await assert.rejects(n.refresh('khong_co'), (e: ErrorWithDetail) => e.status === 404)
})

test('a registered link whose rows the sync could not read keeps its last data and records why', async () => {
  const { db, gw } = platform()
  db.configs.push({ slug: 'ncc', ten: 'NCC', phong_ban: 'Mua hàng', url: 'https://a.example/ncc.csv', token: null })
  db.registered = { khoa: 'mst', khai_niem: { mst: 'Vendor.taxCode', sdt: 'Vendor.phone' } }
  const n = createNguonNgoai({ gw, bffToken: async () => 'svc', read: async () => 'mst,sdt\n0310000001,09O9\n0310000002,0909123456\n',
    now: () => Date.parse('2026-11-13T03:00:00Z'), log: { warn() {} } })
  const out = await n.refresh('ncc')
  assert.equal(out.rows, null)
  assert.equal(out.error, 'Dữ liệu chưa nhận được: Dòng 2: số điện thoại "09O9" phải có ít nhất 9 chữ số')
  assert.deepEqual(db.patches[0], { loi: out.error, loi_luc: '2026-11-13T03:00:00.000Z' })
  assert.equal(db.loads.length, 0)
  assert.match(db.regPath!, /view=eq\.ngoai_ncc&trang_thai=eq\.hoat-dong/)
})

// A fake gateway for file sources: configs, versions, the catalog, registrations and each source's current rows.
function filePlatform({ registered = null, catalog = null, rows = [] }: {
  registered?: Record<string, unknown> | null
  catalog?: Record<string, unknown> | null
  rows?: Array<Record<string, unknown>>
} = {}) {
  const db: {
    configs: Array<Record<string, unknown>>
    loads: Array<Record<string, unknown>>
    patches: Array<Record<string, unknown>>
    versions: Array<{ slug: string; so: number; [key: string]: unknown }>
    asked: string[]
  } = { configs: [], loads: [], patches: [], versions: [], asked: [] }
  const gw: GwFn = async (_svc, path, opts: GwOptions = {}) => {
    db.asked.push(path)
    if (path.startsWith('/data/nguon_ngoai?slug=eq.') && opts.method === 'PATCH') { db.patches.push(opts.body as Record<string, unknown>); return null }
    if (path.startsWith('/data/nguon_ngoai?slug=eq.')) {
      const slug = decodeURIComponent(path.split('slug=eq.')[1].split('&')[0])
      return db.configs.filter((c) => c.slug === slug && (!path.includes('kieu=eq.tep') || c.kieu === 'tep'))
    }
    if (path.startsWith('/data/nguon_ngoai?kieu=eq.')) return db.configs.filter((c) => path.includes(`kieu=eq.${c.kieu ?? 'link'}`))
    if (path === '/data/nguon_ngoai' && opts.method === 'POST') { db.configs.push(opts.body as Record<string, unknown>); return null }
    if (path === '/data/rpc/nguon_ngoai_nap') { db.loads.push((opts.body as { p: Record<string, unknown> }).p); return (opts.body as { p: { dong: unknown[] } }).p.dong.length }
    if (path.startsWith('/data/nguon_ngoai_ban?')) return db.versions.filter((v) => path.includes(`slug=eq.${v.slug}`)).sort((a, b) => b.so - a.so).slice(0, 1)
    if (path === '/data/nguon_ngoai_ban') { db.versions.push(opts.body as { slug: string; so: number; [key: string]: unknown }); return null }
    if (path.startsWith('/data/nguon_du_lieu?')) return catalog ? [{ cot: catalog }] : []
    if (path.startsWith('/data/ekg_nguon?')) return registered ? [registered] : []
    if (path.startsWith('/data/ngoai_')) return rows
    throw new Error(`unexpected ${path}`)
  }
  return { db, gw }
}
const units = [{ ma_dv: 'mkt', ten: 'Phòng Marketing', nhom_truong: 'tp-mkt' }, { ma_dv: 'kho', ten: 'Kho vận', nhom_truong: 'tp-kho' }]
const head = { username: 'tp.mkt', roles: ['tp-mkt'] }
const staff = { username: 'nv.mkt', roles: ['nhan-vien'] }
const fileService = (gw: GwFn) => createNguonNgoai({ gw, bffToken: async () => 'svc', now: () => Date.parse('2026-11-10T03:00:00Z'), log: { warn() {} } })
const CSV = 'Mã số thuế,Tên\n0101234567,An Phát\n0109876543,Bình Minh\n'

test('a unit head adds a file source of their unit: loaded, kept as kieu tep with its owner, version 1', async () => {
  const { db, gw } = filePlatform()
  const out = await fileService(gw).upload({ ten: 'Nhà cung cấp quà tặng', don_vi: 'mkt', csv: CSV }, head, units)
  assert.deepEqual(out, { slug: 'nha_cung_cap_qua_tang', view: 'ngoai_nha_cung_cap_qua_tang', rows: 2, so: 1, khacBiet: { them: 2, bot: 0, sua: 0 } })
  assert.deepEqual(db.configs[0], { slug: 'nha_cung_cap_qua_tang', ten: 'Nhà cung cấp quà tặng', phong_ban: 'Phòng Marketing', don_vi: 'mkt',
    phu_trach: 'tp.mkt', kieu: 'tep', url: null, doc_luc: '2026-11-10T03:00:00.000Z', so_dong: 2, tao_boi: 'tp.mkt' })
  assert.deepEqual(db.versions[0], { slug: 'nha_cung_cap_qua_tang', so: 1, tai_boi: 'tp.mkt', so_dong: 2, them: 2, bot: 0, sua: 0 })
})

test('only the unit head or the administrator adds a file source of a unit', async () => {
  const { gw } = filePlatform()
  await assert.rejects(fileService(gw).upload({ ten: 'X', don_vi: 'mkt', csv: CSV }, staff, units), (e: ErrorWithDetail) => e.status === 403)
  await assert.rejects(fileService(gw).upload({ ten: 'X', don_vi: 'kho', csv: CSV }, head, units), (e: ErrorWithDetail) => e.status === 403)
  await assert.rejects(fileService(gw).upload({ ten: 'X', don_vi: 'khong-co', csv: CSV }, head, units), (e: ErrorWithDetail) => e.status === 400)
})

test('the person in charge uploads a new version: what changed against the current rows, the next version number', async () => {
  const reg = { khoa: 'ma_so_thue', khai_niem: { ma_so_thue: 'Vendor.taxCode', ten: 'Vendor.name' }, trang_thai: 'hoat-dong' }
  const catalog = { ma_so_thue: { nhan: 'Mã số thuế', thu_tu: 1 }, ten: { nhan: 'Tên', thu_tu: 2 } }
  const { db, gw } = filePlatform({ registered: reg, catalog, rows: [{ ma_so_thue: '0101234567', ten: 'An Phát' }, { ma_so_thue: '0105555555', ten: 'Cũ' }] })
  db.configs.push({ slug: 'qua', ten: 'Quà', phong_ban: 'Phòng Marketing', don_vi: 'mkt', phu_trach: 'nv.mkt', kieu: 'tep' })
  db.versions.push({ slug: 'qua', so: 3 })
  const out = await fileService(gw).upload({ slug: 'qua', csv: 'Mã số thuế,Tên\n0101234567,An Phát JSC\n0109876543,Bình Minh\n' }, staff, units)
  assert.deepEqual([out.so, out.khacBiet], [4, { them: 1, bot: 1, sua: 1 }])
  assert.equal(db.patches[0].so_dong, 2)
})

test('a new file is checked under the meaning its columns were given, before anything is stored', async () => {
  const { db, gw } = filePlatform()
  const n = fileService(gw)
  const reg = { khoa: 'ma_so_thue', khai_niem: { ma_so_thue: 'Vendor.taxCode' } }
  assert.deepEqual((await n.preview({ csv: CSV, dang_ky: reg })).problems, [])
  assert.deepEqual((await n.preview({ csv: 'Mã số thuế,Tên\n123,A\n', dang_ky: reg })).problems, ['Dòng 2: mã số thuế "123" phải có 10 hoặc 13 chữ số'])
  assert.deepEqual((await n.preview({ csv: 'Mã số thuế,Tên\n123,A\n', dang_ky: 'x' })).problems, [], 'anything else is no registration')
  assert.equal(db.loads.length, 0)
})

test('a new version is refused, nothing loaded, for changed columns of a registered source or a bad key', async () => {
  const reg = { khoa: 'ma_so_thue', khai_niem: { ma_so_thue: 'Vendor.taxCode' }, trang_thai: 'hoat-dong' }
  const catalog = { ma_so_thue: { nhan: 'Mã số thuế', thu_tu: 1 }, ten: { nhan: 'Tên', thu_tu: 2 } }
  const { db, gw } = filePlatform({ registered: reg, catalog })
  db.configs.push({ slug: 'qua', ten: 'Quà', phong_ban: 'Phòng Marketing', don_vi: 'mkt', phu_trach: 'nv.mkt', kieu: 'tep' })
  const n = fileService(gw)
  const changed = await n.preview({ slug: 'qua', csv: 'Mã số thuế,SĐT\n0101234567,0909\n' })
  assert.match(changed.problems[0]!, /^Các cột khác bản trước\. Thêm: SĐT\. Thiếu: Tên\./)
  assert.equal((changed as Record<string, unknown>).parsed, undefined, 'the preview sent to the browser carries no parsed copy')
  await assert.rejects(n.upload({ slug: 'qua', csv: 'Mã số thuế,Tên\n0101234567,A\n0101234567,B\n' }, staff, units),
    (e: ErrorWithDetail) => e.status === 400 && /đã có ở dòng 2/.test(e.message))
  await assert.rejects(n.upload({ slug: 'qua', csv: CSV }, { username: 'nv.kho', roles: ['tp-kho'] }, units), (e: ErrorWithDetail) => e.status === 403)
  assert.equal(db.loads.length, 0)
})

test('the 30-minute reread asks only for links, and a file source cannot be reread', async () => {
  const { db, gw } = filePlatform()
  db.configs.push({ slug: 'qua', kieu: 'tep' })
  const n = fileService(gw)
  await n.refreshAll()
  assert.ok(db.asked.includes('/data/nguon_ngoai?kieu=eq.link&select=slug&order=slug'))
  await assert.rejects(n.refresh('qua'), (e: ErrorWithDetail) => e.status === 409)
})

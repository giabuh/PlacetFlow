// SPDX-License-Identifier: Apache-2.0
// Spec 4 (C3): who reads and writes regulations, both inputs, versions with comparison, proposals, links; fake gateway.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { GwOptions } from '../../infra/platform.ts'
import { HttpError } from '../../errors.ts'
import { clearDmnCache } from '../dmn-cache.ts'
import { QueueFullError } from '../../infra/pdftext.ts'
import type { QuyCheDetailResponse, QuyCheLienKetListResponse, QuyCheListResponse, QuyCheSaveResponse, QuyCheSoSanhResponse, QuyCheUngVienResponse, QuyCheXemTruocResponse } from '../types.ts'

const read = (p: string): string => readFileSync(new URL(`../../../processes/${p}`, import.meta.url), 'utf8')
const MUA = read('doanh-nghiep/mua-sam.bpmn20.xml') // managed by ban-giam-doc
const OTHER = MUA.replace('<flowable:value>ban-giam-doc,qt-tai-chinh</flowable:value>', '<flowable:value>tp-kd</flowable:value>')
const DMN = read('doanh-nghiep/mua-sam.cap-duyet.dmn')
const DEFS = [{ id: 'mua-sam:1:1', key: 'mua-sam', name: 'Mua sắm' }, { id: 'khac:1:1', key: 'khac', name: 'Quy trình khác' }]
const V1 = 'Điều 1. Thẩm quyền phê duyệt\nVượt ngưỡng Trưởng phòng được duyệt thì Ban Giám đốc duyệt.\nĐiều 2. Hồ sơ\nLưu hồ sơ.'
const V2 = 'Điều 1. Thẩm quyền phê duyệt\nNgưỡng mới của Trưởng phòng được duyệt.\nĐiều 2. Hồ sơ\nLưu hồ sơ.\nĐiều 3. Khác\nNội dung khác.'
const R4 = 'luat:mua-sam:muaSam_capDuyet#r4'
const ADMIN = { username: 'qt', roles: ['quan-tri-quy-trinh', 'ban-giam-doc'], token: 'u' }

type HarnessDeps = Record<string, unknown>

async function harness(t: TestContext, user = ADMIN, deps: HarnessDeps = {}) {
  const db: {
    quy_che: Array<{ ma: string; ten: string; phien_ban: number; at: string }>
    dieu: Array<{ ma: string; phien_ban: number; ref: string; bam: string; [key: string]: unknown }>
    lk: Array<Record<string, unknown>>
    touched: number
    paths: string[]
    rpc: Array<{ ma: string; ten: string; dieu: Array<{ ref: string; bam: string; [key: string]: unknown }> }>
    badBpmn?: string
    dmnDown?: boolean
    hide?: string
    unlisted?: string
    sqlError?: string
  } = { quy_che: [], dieu: [], lk: [], touched: 0, paths: [], rpc: [] }
  const val = (url: URL, k: string): string | null => { const v = url.searchParams.get(k); return v === null ? null : v.replace(/^eq\./, '') } // literal, as PostgREST reads eq.
  const gw = async (_tok: string, path: string, opts: GwOptions = {}): Promise<unknown> => {
    db.paths.push(path)
    const url = new URL(`http://x${path}`)
    if (opts.raw && path.includes('/process-definitions/')) {
      if (db.badBpmn && path.includes(db.badBpmn)) throw Object.assign(new Error('Flowable 503'), { status: 503 })
      return path.includes('khac') ? OTHER : MUA
    }
    if (opts.raw && db.dmnDown) throw Object.assign(new Error('Flowable 503'), { status: 503 })
    if (opts.raw) return DMN
    if (path.startsWith('/data/cau_hinh?')) return []
    if (path.startsWith('/workflow/repository/process-definitions?')) {
      const key = url.searchParams.get('key')
      // db.hide: deployed no more; db.unlisted: deployed but past the listing's page.
      if (key) return { total: 1, data: DEFS.filter((d) => d.key === key && d.key !== db.hide) }
      return { total: 2, data: DEFS.filter((d) => d.key !== db.hide && d.key !== db.unlisted) }
    }
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?')) return { data: [{ deploymentId: 'd1', resourceName: 'cap.dmn' }] }
    if (path.startsWith('/workflow/runtime/process-instances?')) return { total: 3 }
    if (url.pathname === '/data/quy_che') return db.quy_che.filter((r) => !val(url, 'ma') || r.ma === val(url, 'ma'))
    if (url.pathname === '/data/quy_che_dieu') return db.dieu.filter((r) => (!val(url, 'ma') || r.ma === val(url, 'ma')) && (!val(url, 'phien_ban') || r.phien_ban === +val(url, 'phien_ban')!))
    if (url.pathname === '/data/quy_che_lien_ket') return db.lk.filter((r) => (!val(url, 'ma') || r.ma === val(url, 'ma')) && (!val(url, 'ref') || r.ref === val(url, 'ref')) && (!val(url, 'trang_thai') || r.trang_thai === val(url, 'trang_thai')))
    if (path === '/data/rpc/quy_che_luu') {
      if (db.sqlError) throw Object.assign(new HttpError(502, 'x'), { detail: `POST ${path} -> 400 {"code":"22023","message":"${db.sqlError}"}` })
      const p = (opts.body as { p: { ma: string; ten: string; dieu: Array<{ ref: string; bam: string; [key: string]: unknown }> } }).p
      db.rpc.push(p)
      const cur = db.quy_che.find((r) => r.ma === p.ma)
      const last = cur && db.dieu.filter((d) => d.ma === p.ma && d.phien_ban === cur.phien_ban)
      if (last && JSON.stringify(last.map((d) => [d.ref, d.bam])) === JSON.stringify(p.dieu.map((d) => [d.ref, d.bam]))) return { ma: p.ma, phien_ban: cur.phien_ban, moi: false }
      const v = (cur?.phien_ban ?? 0) + 1
      db.quy_che = db.quy_che.filter((r) => r.ma !== p.ma).concat({ ma: p.ma, ten: p.ten, phien_ban: v, at: 'now' })
      db.dieu.push(...p.dieu.map((d) => ({ ma: p.ma, phien_ban: v, ...d })))
      return { ma: p.ma, phien_ban: v, moi: true }
    }
    if (path === '/data/rpc/quy_che_lien_ket_luu') {
      const p = (opts.body as { p: Record<string, unknown> }).p
      // As the SQL: a proposal only refreshes a proposal.
      const cur = db.lk.find((r) => r.ma === p.ma && r.ref === p.ref && r.loai === p.loai && r.quy_trinh === p.quy_trinh && r.dich === p.dich)
      if (cur && p.trang_thai === 'de-xuat' && cur.trang_thai !== 'de-xuat') return cur
      db.lk = db.lk.filter((r) => !(r.ma === p.ma && r.ref === p.ref && r.loai === p.loai && r.quy_trinh === p.quy_trinh && r.dich === p.dich)).concat(p)
      return p
    }
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const app = await buildApp({ logger: false, gw, bffToken: async () => 'service', ekgSync: { run: async () => ({}), touch() { db.touched++ }, start() {} },
    verifyUser: async () => user, ...deps } as unknown as AppDeps)
  t.after(() => app.close())
  const call = (method: 'GET' | 'POST', url: string, payload?: object) => app.inject({ method, url, headers: { authorization: 'Bearer test' }, ...(payload && { payload }) })
  return { db, call }
}
const stubAi = (out: unknown) => ({ propose: async () => out })

test('staff get 403 everywhere; a leader reads but cannot write; unknown regulation is 404', async (t) => {
  const staff = await harness(t, { username: 'nv', roles: ['nhan-vien'], token: 'u' })
  for (const [m, u, b] of [['GET', '/api/quy-che'], ['GET', '/api/quy-che/x-y'], ['POST', '/api/quy-che', { ten: 'a', text: V1 }], ['GET', '/api/quy-che/ung-vien?quyTrinh=mua-sam']] as Array<['GET' | 'POST', string, object?]>) {
    assert.equal((await staff.call(m, u, b)).statusCode, 403, u)
  }
  assert.equal((await staff.call('GET', '/api/quy-che')).json().message, 'Bạn không được xem quy chế')
  const lead = await harness(t, { username: 'gd', roles: ['ban-giam-doc'], token: 'u' })
  assert.equal((await lead.call('GET', '/api/quy-che')).statusCode, 200)
  const w = await lead.call('POST', '/api/quy-che', { ten: 'a quy', text: V1 })
  assert.equal(w.statusCode, 403); assert.equal(w.json().message, 'Chỉ quản trị quy trình được dùng chức năng này')
  assert.equal((await lead.call('POST', '/api/quy-che/x-y/lien-ket', {})).statusCode, 403)
  const adm = await harness(t)
  assert.equal((await adm.call('GET', '/api/quy-che/khong-co')).statusCode, 404)
  assert.equal((await adm.call('GET', '/api/quy-che/khong-co')).json().message, 'Không tìm thấy quy chế này')
})

test('register by text: slug, version 2 with soSanh, identical upload is not new, sync touched', async (t) => {
  const { db, call } = await harness(t)
  const r1 = await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V1 })
  assert.equal(r1.statusCode, 200, r1.body)
  assert.deepEqual([r1.json<QuyCheSaveResponse>().ma, r1.json<QuyCheSaveResponse>().phienBan, r1.json<QuyCheSaveResponse>().moi, r1.json<QuyCheSaveResponse>().soSanh], ['quy-che-chi-tieu', 1, true, null])
  assert.equal(db.touched, 1)
  const same = await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V1 })
  assert.equal(same.json<QuyCheSaveResponse>().moi, false)
  const r2 = await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V2 })
  const st = Object.fromEntries(r2.json<QuyCheSaveResponse>().soSanh!.map((d) => [d.ref, d.status]))
  assert.deepEqual([r2.json<QuyCheSaveResponse>().phienBan, st], [2, { 'Điều 1': 'doi', 'Điều 2': 'giu', 'Điều 3': 'them' }])
  const list = (await call('GET', '/api/quy-che')).json<QuyCheListResponse>().items
  assert.deepEqual(list.map((i) => [i.ma, i.phienBan, i.soDieu, i.chuaThucThi]), [['quy-che-chi-tieu', 2, 3, 3]])
})

test('a version is compared with the one the RPC left behind, read after the RPC', async (t) => {
  const { db, call } = await harness(t)
  await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V1 })
  db.paths.length = 0
  const r = await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V2 })
  assert.equal(r.json<QuyCheSaveResponse>().soSanh!.length, 3)
  const at = db.paths.indexOf('/data/rpc/quy_che_luu')
  assert.ok(at >= 0 && !db.paths.some((p) => p.startsWith('/data/quy_che?')), 'no read of the version before the lock')
  assert.ok(db.paths.slice(at).some((p) => p.startsWith('/data/quy_che_dieu?') && p.includes('phien_ban=eq.1')))
})

test('input checks: exactly one of text and fileKey, no Điều, bad ma', async (t) => {
  const { call } = await harness(t)
  for (const b of [{ ten: 'a quy' }, { ten: 'a quy', text: V1, fileKey: 'x' }, { text: V1 }, { ten: 'a quy', text: 'x'.repeat(200_001) }, { ten: 'a quy', text: V1, ma: 'Bad Ma' }]) {
    const r = await call('POST', '/api/quy-che', b)
    assert.equal(r.statusCode, 400); assert.equal(r.json().message, 'Thiếu hoặc sai thông tin')
  }
  const none = await call('POST', '/api/quy-che', { ten: 'a quy', text: 'Không có gì ở đây' })
  assert.equal(none.statusCode, 400); assert.equal(none.json().message, 'Không tìm thấy Điều nào trong văn bản')
})

const KEY = '12345678-1234-1234-1234-123456789abc/q.pdf'
const mine = new Headers({ 'x-amz-meta-owner': 'qt' })
const pdf = (headers = mine) => ({ headers, arrayBuffer: async () => new TextEncoder().encode('%PDF-1.4 fake').buffer })
test('a PDF: its text is split; unreadable is 400 with the reason; a full queue is 503', async (t) => {
  const ok = await harness(t, ADMIN, { getFile: async () => pdf(), pdfExtract: async () => `${V1}\n${'.'.repeat(300)}` })
  const r = await ok.call('POST', '/api/quy-che', { ten: 'Từ tệp', fileKey: KEY })
  assert.equal(r.statusCode, 200, r.body); assert.equal(ok.db.rpc[0].dieu.length, 2)
  const bad = await harness(t, ADMIN, { getFile: async () => ({ headers: mine, arrayBuffer: async () => new TextEncoder().encode('hello').buffer }) })
  const b = await bad.call('POST', '/api/quy-che', { ten: 'Từ tệp', fileKey: KEY })
  assert.equal(b.statusCode, 400); assert.match(b.json().message, /không phải tệp PDF/)
  const busy = await harness(t, ADMIN, { getFile: async () => pdf(), pdfExtract: async () => { throw new QueueFullError('full') } })
  const q = await busy.call('POST', '/api/quy-che', { ten: 'Từ tệp', fileKey: KEY })
  assert.equal(q.statusCode, 503); assert.equal(q.json().message, 'Đang bận đọc tệp, hãy thử lại sau ít phút')
})

test('a fileKey must be the admin\'s own upload: another person\'s or a legacy file is refused and never read', async (t) => {
  for (const headers of [new Headers({ 'x-amz-meta-owner': 'sv1' }), new Headers()]) {
    const h = await harness(t, ADMIN, { getFile: async () => pdf(headers), pdfExtract: async () => assert.fail('foreign file read') })
    const r = await h.call('POST', '/api/quy-che', { ten: 'Từ tệp', fileKey: KEY })
    assert.equal(r.statusCode, 400, r.body); assert.match(r.json().message, /không tìm thấy tệp/); assert.equal(h.db.rpc.length, 0)
  }
  const down = await harness(t, ADMIN, { getFile: async () => { throw new Error('S3 get: HTTP 500') } })
  assert.equal((await down.call('POST', '/api/quy-che', { ten: 'Từ tệp', fileKey: KEY })).statusCode, 500)
})

test('proposals: stored as de-xuat from the model, from keywords when it fails, never over a settled link', async (t) => {
  const ai = await harness(t, ADMIN, { quyCheAi: stubAi([{ id: R4, lyDo: 'Cùng ngưỡng' }, { id: 'ngoai:x:y', lyDo: 'no' }]) })
  await ai.call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V1 })
  const r = await ai.call('POST', '/api/quy-che/quy-che-chi-tieu/de-xuat', { ref: 'Điều 1' })
  assert.equal(r.statusCode, 200, r.body)
  assert.deepEqual(r.json<QuyCheLienKetListResponse>().lienKet.map((l) => [l.dich, l.trangThai, l.nguon, l.lyDo, l.tinhTrang]), [['muaSam_capDuyet#r4', 'de-xuat', 'ai', 'Cùng ngưỡng', null]])
  assert.equal(ai.db.lk[0].trang_thai, 'de-xuat')
  const kw = await harness(t, ADMIN, { quyCheAi: stubAi(null) })
  await kw.call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V1 })
  const k = await kw.call('POST', '/api/quy-che/quy-che-chi-tieu/de-xuat', { ref: 'Điều 1' })
  assert.ok(k.json<QuyCheLienKetListResponse>().lienKet.length > 0 && k.json<QuyCheLienKetListResponse>().lienKet.every((l) => l.nguon === 'tu-khoa'))
  const dong = await kw.call('POST', '/api/quy-che/quy-che-chi-tieu/lien-ket', { ref: 'Điều 1', loai: 'luat', quyTrinh: 'mua-sam', dich: 'muaSam_capDuyet#r4', trangThai: 'dong-y' })
  assert.equal(dong.statusCode, 200, dong.body)
  await kw.call('POST', '/api/quy-che/quy-che-chi-tieu/de-xuat', { ref: 'Điều 1' })
  assert.equal(kw.db.lk.find((l) => l.dich === 'muaSam_capDuyet#r4')!.trang_thai, 'dong-y')
  assert.equal((await kw.call('POST', '/api/quy-che/quy-che-chi-tieu/de-xuat', { ref: 'Điều 9' })).statusCode, 400)
  // a person can confirm or reject; "de-xuat" is not something to send
  const bad = await kw.call('POST', '/api/quy-che/quy-che-chi-tieu/lien-ket', { ref: 'Điều 1', loai: 'luat', quyTrinh: 'mua-sam', dich: 'muaSam_capDuyet#r4', trangThai: 'de-xuat' })
  assert.equal(bad.statusCode, 400)
})

test('manual link: stores hashes, detail shows state and unenforced; unmanaged process is 403; vanished row is 400', async (t) => {
  const { db, call } = await harness(t, ADMIN)
  await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V1 })
  const body = (o?: Record<string, unknown>) => ({ ref: 'Điều 1', loai: 'luat', quyTrinh: 'mua-sam', dich: 'muaSam_capDuyet#r4', trangThai: 'dong-y', ...o })
  const u = '/api/quy-che/quy-che-chi-tieu/lien-ket'
  const ok = await call('POST', u, body())
  assert.equal(ok.statusCode, 200, ok.body)
  assert.deepEqual(ok.json<QuyCheLienKetListResponse>().lienKet.map((l) => [l.loai, l.quyTrinh, l.quyTrinhTen, l.nguon, l.tinhTrang]), [['luat', 'mua-sam', 'Mua sắm', 'nguoi', 'ok']])
  assert.ok(db.lk[0].bam_dieu && db.lk[0].bam_dich && db.touched >= 2)
  const un = await call('POST', u, body({ quyTrinh: 'khac' }))
  assert.equal(un.statusCode, 403); assert.equal(un.json().message, 'Quy trình này do nhóm khác quản lý')
  assert.equal((await call('POST', u, body({ dich: 'muaSam_capDuyet#r99' }))).statusCode, 400)
  assert.equal((await call('POST', u, body({ loai: 'x' }))).statusCode, 400)
  const d = (await call('GET', '/api/quy-che/quy-che-chi-tieu')).json<QuyCheDetailResponse>()
  assert.deepEqual([d.phienBan, d.phienBans, d.chuaThucThi], [1, [1], ['Điều 2']])
  assert.equal(d.dieu[0].lienKet[0].nhan.includes('dòng 4'), true)
  // The clause text changes -> the link asks for a second look.
  await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V2 })
  assert.equal((await call('GET', '/api/quy-che/quy-che-chi-tieu')).json<QuyCheDetailResponse>().dieu[0].lienKet[0].tinhTrang, 'xem-lai')
  assert.equal((await call('GET', '/api/quy-che/quy-che-chi-tieu?phienBan=3')).statusCode, 404)
  assert.equal((await call('GET', '/api/quy-che/quy-che-chi-tieu?phienBan=x')).statusCode, 400)
})

test('a process admin who does not manage a process neither links to it nor sees its links', async (t) => {
  const other = { username: 'qt2', roles: ['quan-tri-quy-trinh'], token: 'u' } // mua-sam names ban-giam-doc
  const { db, call } = await harness(t, other)
  await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V1 })
  db.lk.push({ ma: 'quy-che-chi-tieu', ref: 'Điều 1', loai: 'luat', quy_trinh: 'mua-sam', dich: 'muaSam_capDuyet#r4', trang_thai: 'dong-y', nguon: 'nguoi', bam_dieu: 'a', bam_dich: 'b' })
  const r = await call('POST', '/api/quy-che/quy-che-chi-tieu/lien-ket', { ref: 'Điều 1', loai: 'buoc', quyTrinh: 'mua-sam', dich: 'tpReview', trangThai: 'dong-y' })
  assert.equal(r.statusCode, 403)
  assert.equal((await call('GET', '/api/quy-che/ung-vien?quyTrinh=mua-sam')).statusCode, 403)
  assert.deepEqual((await call('GET', '/api/quy-che/quy-che-chi-tieu')).json<QuyCheDetailResponse>().dieu[0].lienKet, [])
})

test('ung-vien lists the candidates without the hash; so-sanh lists affected processes with running counts', async (t) => {
  const { call } = await harness(t, ADMIN)
  const c = (await call('GET', '/api/quy-che/ung-vien?quyTrinh=mua-sam')).json<QuyCheUngVienResponse>().items
  assert.ok(c.some((x) => x.id === R4) && c.some((x) => x.loai === 'buoc'))
  assert.deepEqual(Object.keys(c[0]).sort(), ['dich', 'id', 'label', 'loai', 'quyTrinh', 'text'])
  assert.equal((await call('GET', '/api/quy-che/ung-vien?quyTrinh=khong')).statusCode, 404)
  await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V1 })
  await call('POST', '/api/quy-che/quy-che-chi-tieu/lien-ket', { ref: 'Điều 1', loai: 'luat', quyTrinh: 'mua-sam', dich: 'muaSam_capDuyet#r4', trangThai: 'dong-y' })
  assert.equal((await call('GET', '/api/quy-che/quy-che-chi-tieu/so-sanh')).statusCode, 400) // one version only
  await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V2 })
  const s = (await call('GET', '/api/quy-che/quy-che-chi-tieu/so-sanh?tu=1')).json<QuyCheSoSanhResponse>()
  assert.deepEqual([s.tu, s.den], [1, 2])
  const by = Object.fromEntries(s.dieu.map((d) => [d.ref, d]))
  assert.deepEqual(by['Điều 1'].anhHuong, [{ key: 'mua-sam', name: 'Mua sắm', dangChay: 3 }])
  assert.deepEqual([by['Điều 2'].status, by['Điều 2'].anhHuong, by['Điều 3'].status], ['giu', [], 'them'])
})

test('a preview shows the split and what it would take away, and writes nothing', async (t) => {
  const { db, call } = await harness(t, ADMIN)
  const ask = async (text: string) => { const r = await call('POST', '/api/quy-che/xem-truoc', { ten: 'Quy chế chi tiêu', text }); assert.equal(r.statusCode, 200, r.body); return r.json<QuyCheXemTruocResponse>() }
  const first = await ask(V1)
  assert.deepEqual([first.phienBan, first.soSanh, first.dieu.map((d) => [d.ref, d.tieuDe])], [1, null, [['Điều 1', 'Thẩm quyền phê duyệt'], ['Điều 2', 'Hồ sơ']]])
  assert.equal(db.rpc.length, 0)
  await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V1 })
  db.lk.push(confirmed({ quy_trinh: 'mua-sam' }))
  const written = db.rpc.length
  const next = await ask('Điều 2. Hồ sơ\nLưu hồ sơ.')
  assert.equal(next.phienBan, 2)
  assert.deepEqual(next.soSanh!.map((d) => [d.ref, d.status, d.anhHuong]), [['Điều 2', 'giu', []], ['Điều 1', 'bo', [{ key: 'mua-sam', name: 'Mua sắm', dangChay: 3 }]]])
  assert.equal(db.rpc.length, written)
  assert.equal((await call('POST', '/api/quy-che/xem-truoc', { ten: 'X', text: 'không có gì' })).statusCode, 400)
  const leader = await harness(t, { username: 'gd', roles: ['ban-giam-doc'], token: 'u' })
  assert.equal((await leader.call('POST', '/api/quy-che/xem-truoc', { ten: 'X', text: V1 })).statusCode, 403)
})

const confirmed = (o?: Record<string, unknown>) => ({ ma: 'quy-che-chi-tieu', ref: 'Điều 1', loai: 'buoc', quy_trinh: 'khac', dich: 'tpReview', trang_thai: 'dong-y', nguon: 'nguoi', bam_dieu: 'a', bam_dich: 'b', ...o })
test('one unreadable process BPMN fails neither the detail nor the comparison; its name falls back to the key', async (t) => {
  const { db, call } = await harness(t, ADMIN)
  await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V1 })
  db.lk.push(confirmed())
  await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V2 })
  db.badBpmn = 'khac'
  const d = await call('GET', '/api/quy-che/quy-che-chi-tieu')
  assert.equal(d.statusCode, 200, d.body)
  assert.deepEqual(d.json<QuyCheDetailResponse>().dieu[0].lienKet.map((l) => [l.quyTrinh, l.quyTrinhTen, l.tinhTrang]), [['khac', 'khac', null]])
  const s = await call('GET', '/api/quy-che/quy-che-chi-tieu/so-sanh?tu=1')
  assert.equal(s.statusCode, 200, s.body)
  assert.deepEqual(s.json<QuyCheSoSanhResponse>().dieu.find((x) => x.ref === 'Điều 1')!.anhHuong, [{ key: 'khac', name: 'khac', dangChay: 0 }])
})

test('so-sanh counts running instances once per process, however many Điều changed', async (t) => {
  const { db, call } = await harness(t, ADMIN)
  await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V1 })
  db.lk.push(confirmed({ quy_trinh: 'mua-sam', loai: 'luat', dich: 'muaSam_capDuyet#r4' }), confirmed({ ref: 'Điều 2', quy_trinh: 'mua-sam', loai: 'luat', dich: 'muaSam_capDuyet#r4' }))
  await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: 'Điều 1. Khác hẳn\nNội dung mới.\nĐiều 2. Hồ sơ khác\nLưu khác.' })
  db.paths.length = 0
  assert.equal((await call('GET', '/api/quy-che/quy-che-chi-tieu/so-sanh?tu=1')).statusCode, 200)
  assert.equal(db.paths.filter((x) => x.startsWith('/workflow/runtime/process-instances?')).length, 1)
})

test('a link to a process that is no longer deployed can be rejected by an administrator, not confirmed or created', async (t) => {
  const { db, call } = await harness(t, ADMIN)
  await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V1 })
  db.lk.push(confirmed({ nguoi: ADMIN.username }))
  db.hide = 'khac'
  const body = { ref: 'Điều 1', loai: 'buoc', quyTrinh: 'khac', dich: 'tpReview' }
  assert.equal((await call('POST', U, { ...body, trangThai: 'dong-y' })).statusCode, 404)
  assert.equal((await call('POST', U, { ...body, dich: 'khongCo', trangThai: 'tu-choi' })).statusCode, 404)
  const r = await call('POST', U, { ...body, trangThai: 'tu-choi' })
  assert.equal(r.statusCode, 200, r.body)
  assert.equal(db.lk[0].trang_thai, 'tu-choi')
  const staff = await harness(t, { username: 'nv', roles: ['nhan-vien'], token: 'u' })
  assert.equal((await staff.call('POST', U, { ...body, trangThai: 'tu-choi' })).statusCode, 403)
})

test('on a gone process only the admin who confirmed the link may reject it', async (t) => {
  const { db, call } = await harness(t, ADMIN)
  await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V1 })
  db.lk.push(confirmed({ nguoi: 'someone-else' }))
  db.hide = 'khac'
  const body = { ref: 'Điều 1', loai: 'buoc', quyTrinh: 'khac', dich: 'tpReview', trangThai: 'tu-choi' }
  const r = await call('POST', U, body)
  assert.equal(r.statusCode, 403); assert.equal(r.json().message, 'Quy trình này do nhóm khác quản lý')
  assert.equal(db.lk[0].trang_thai, 'dong-y')
  db.lk[0].nguoi = ADMIN.username
  assert.equal((await call('POST', U, body)).statusCode, 200)
  assert.equal(db.lk[0].trang_thai, 'tu-choi')
})

test('a process missing from the listing but found by key is present: its owner is checked, not skipped', async (t) => {
  const other = { username: 'qt2', roles: ['quan-tri-quy-trinh'], token: 'u' } // khac names tp-kd
  const { db, call } = await harness(t, other)
  await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V1 })
  db.lk.push(confirmed({ nguoi: 'qt2' }))
  db.unlisted = 'khac'
  const r = await call('POST', U, { ref: 'Điều 1', loai: 'buoc', quyTrinh: 'khac', dich: 'tpReview', trangThai: 'tu-choi' })
  assert.equal(r.statusCode, 403); assert.equal(db.lk[0].trang_thai, 'dong-y')
  const adm = await harness(t, ADMIN)
  adm.db.unlisted = 'mua-sam'
  const c = await adm.call('GET', '/api/quy-che/ung-vien?quyTrinh=mua-sam')
  assert.equal(c.statusCode, 200, c.body)
})

test('a text with too many "Điều" lines is a 400 with its own message', async (t) => {
  const { call } = await harness(t)
  const text = Array.from({ length: 2001 }, (_, i) => `Điều ${i + 1}. Tiêu đề`).join('\n')
  const r = await call('POST', '/api/quy-che', { ten: 'Quy chế dài', text })
  assert.equal(r.statusCode, 400); assert.equal(r.json().message, 'Văn bản có quá nhiều dòng bắt đầu bằng "Điều", hãy kiểm tra lại tệp')
})

test('a 22023 from SQL is a 400 with a fixed message, or a 404 for an unknown regulation; a long ten is refused first', async (t) => {
  const { db, call } = await harness(t)
  db.sqlError = 'Secret SQL text'
  const r = await call('POST', '/api/quy-che', { ten: 'Quy chế', text: V1 })
  assert.equal(r.statusCode, 400); assert.equal(r.json().message, 'Thiếu hoặc sai thông tin')
  db.sqlError = 'Không tìm thấy quy chế này'
  assert.equal((await call('POST', '/api/quy-che', { ten: 'Quy chế', text: V1 })).statusCode, 404)
  assert.equal((await call('POST', '/api/quy-che', { ten: 'a'.repeat(301), text: V1, ma: 'ok-ma' })).statusCode, 400)
})

const link = { ref: 'Điều 1', loai: 'luat', quyTrinh: 'mua-sam', dich: 'muaSam_capDuyet#r4', trangThai: 'dong-y' }
const U = '/api/quy-che/quy-che-chi-tieu/lien-ket'

test('a long PDF text is refused, never cut; whitespace-only text with a fileKey is not "one input"; reserved codes', async (t) => {
  const long = await harness(t, ADMIN, { getFile: async () => pdf(), pdfExtract: async () => `${'x'.repeat(200_001)}\n${V1}` })
  const r = await long.call('POST', '/api/quy-che', { ten: 'Dài', fileKey: KEY })
  assert.equal(r.statusCode, 400, r.body); assert.equal(long.db.rpc.length, 0)
  const { call } = await harness(t)
  assert.equal((await call('POST', '/api/quy-che', { ten: 'Tệp', text: '   ', fileKey: KEY })).statusCode, 400)
  assert.equal((await call('POST', '/api/quy-che', { ten: 'Tệp', text: V1, fileKey: KEY })).statusCode, 400)
  assert.equal((await call('POST', '/api/quy-che', { ten: 'Tệp', text: V1, ma: 'ung-vien' })).statusCode, 400)
  assert.equal((await call('POST', '/api/quy-che', { ten: 'Ung vien', text: V1 })).json().ma, 'ung-vien-1')
})

test('an unreadable decision table never fails the page; its links are unknown, not gone', async (t) => {
  const { db, call } = await harness(t)
  await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V1 })
  assert.equal((await call('POST', U, link)).statusCode, 200)
  clearDmnCache()
  db.dmnDown = true
  const d = await call('GET', '/api/quy-che/quy-che-chi-tieu')
  assert.equal(d.statusCode, 200, d.body)
  assert.equal(d.json().dieu[0].lienKet[0].tinhTrang, null)
  assert.equal((await call('GET', '/api/quy-che')).statusCode, 200)
})

test('list and detail agree on a vanished row; it can still be dismissed with tu-choi, not confirmed again', async (t) => {
  const { db, call } = await harness(t)
  await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V1 })
  db.lk.push({ ma: 'quy-che-chi-tieu', ref: 'Điều 1', loai: 'luat', quy_trinh: 'mua-sam', dich: 'muaSam_capDuyet#r99', trang_thai: 'dong-y', nguon: 'nguoi', bam_dieu: 'a', bam_dich: 'b' })
  const d = (await call('GET', '/api/quy-che/quy-che-chi-tieu')).json()
  assert.deepEqual([d.dieu[0].lienKet[0].tinhTrang, d.chuaThucThi], ['mat', ['Điều 1', 'Điều 2']])
  assert.equal((await call('GET', '/api/quy-che')).json().items[0].chuaThucThi, 2)
  const gone = { ...link, dich: 'muaSam_capDuyet#r99' }
  assert.equal((await call('POST', U, gone)).statusCode, 400)
  assert.equal((await call('POST', U, { ...gone, trangThai: 'tu-choi' })).statusCode, 200)
  assert.equal(db.lk[0].trang_thai, 'tu-choi')
  assert.equal((await call('POST', U, { ...link, quyTrinh: 'khong-co' })).statusCode, 404)
})

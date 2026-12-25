// SPDX-License-Identifier: Apache-2.0
// The routes of spec 2 (C8) on a fake platform: who sees the map and who registers sources, what a registration saves and
// sends, the proposal behind a task, and the check before a confirmation task completes.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import type { HTTPMethods } from 'fastify'
import { buildApp } from '../index.ts'
import type { AppDeps } from '../index.ts'
import type { GwOptions } from '../infra/platform.ts'
import { HttpError } from '../errors.ts'
import { checkEntry } from '../ekg/lien-thong-routes.ts'

const UNITS = [{ ma_dv: 'kho', ten: 'Kho vận', nhom_truong: 'tp-kho' }, { ma_dv: 'mh', ten: 'Phòng Mua hàng', nhom_truong: null }]
const col = (nhan: string, thu_tu: number) => ({ nhan, kieu: 'text', thu_tu })
const KHO = { view: 'kho_tai_san', nhan: 'Tài sản', phong_ban: 'Kho vận', ca_nhan: false,
  cot: { ma_ts: col('Mã tài sản', 1), ten: col('Tên tài sản', 2), ncc_ghi_tay: col('Nhà cung cấp (ghi tay)', 3), het_bao_hanh: col('Hết bảo hành', 4) } }
const ADMIN = { username: 'qt.hethong', name: 'Quản trị hệ thống', roles: ['quan-tri-he-thong'], token: 'user' }
const TASK_FORM = [
  { id: 'decision', name: 'Quyết định', type: 'enum', writable: true, required: true, enumValues: [{ id: 'dong-y' }, { id: 'khong-phai' }, { id: 'duyet' }] },
  { id: 'ungVien', name: 'Nhà cung cấp được chọn', type: 'string', writable: true },
]

type TestUser = { username: string; name?: string; roles: string[]; token?: string }
type FixtureState = {
  user: TestUser
  paths: { path: string; body: unknown }[]
  registered: { entry: Record<string, unknown> & { noi_dung: { title: string; unitName: string; mapping: { column: string; conceptLabel: string | null; key: boolean }[] }; don_vi?: string }; group: string; by?: string }[]
  unregistered: string[]
  checked: { task: { id: string }; values: Record<string, unknown> }[]
  touches: number
  active: boolean
  taskDef: string
  mapped?: unknown
  proposal?: unknown
  checkError?: Error | null
  registerError?: Error
  phieu?: unknown[]
  viewer?: unknown
  apNgay?: { view: string; on: boolean; by: string }
  dich?: { view: string; body: Record<string, unknown> }
  extra?: (path: string, opts?: GwOptions) => unknown
  tickets?: unknown[]
  rows?: Record<string, unknown>[]
  completed?: { variables: { name: string; value: unknown }[] }
  synced?: string
}

async function fixture(t: TestContext, over: Partial<FixtureState> = {}) {
  const state: FixtureState = { user: ADMIN, paths: [], registered: [], unregistered: [], checked: [], touches: 0, active: false, taskDef: 'xac-nhan-lien-thong:1:5', ...over }
  const app = await buildApp({ logger: false,
    verifyUser: async (header: string | undefined) => { if (!header) throw new HttpError(401, 'Chưa đăng nhập'); return state.user },
    bffToken: async () => 'service',
    ekgSync: { run: async () => ({}), touch: () => { state.touches++ }, start() {} },
    mapper: async (input: unknown) => { state.mapped = input; return { thuc_the: 'Asset', khoa: 'ma_ts', khai_niem: { ten: 'Asset.name' }, don_vi: 'kho', ly_do: 'Theo tên cột', nguon: 'ai' } },
    lienThong: {
      register: async (_svc: string, entry: FixtureState['registered'][number]['entry'], group: string, by?: string) => { if (state.registerError) throw state.registerError; state.registered.push({ entry, group, by }); return { id: 11, close: null, confirmed: Boolean(by) } },
      unregister: async (_svc: string, view: string) => { state.unregistered.push(view); return view === 'kho_tai_san' },
      proposalOf: async () => state.proposal,
      check: async (_svc: string, task: { id: string }, values: Record<string, unknown>) => { state.checked.push({ task, values }); if (state.checkError) throw state.checkError },
      reconcile: async () => {},
      decide: async () => [],
    },
    phieu: {
      list: async (viewer: unknown) => { state.viewer = viewer; return [{ view: 'mh_ncc', nhan: 'Nhà cung cấp', phieu: state.phieu ?? [] }] },
      setApNgay: async (view: string, on: boolean, user: { username: string }) => { state.apNgay = { view, on, by: user.username }; return { view, apNgay: on } },
      setDich: async (view: string, body: Record<string, unknown>) => { state.dich = { view, body }; return { view, coDiaChi: true } },
      verify: async () => 0, fromRequest: async () => [], fromConflict: async () => null, decide: async () => null,
    },
    gw: async (_token: string, path: string, opts: GwOptions = {}) => {
      if (opts.raw) return '<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"><process id="p"/></definitions>'
      state.paths.push({ path, body: opts.body })
      const extra = state.extra?.(path, opts)
      if (extra === undefined && path.startsWith('/data/nguon_ngoai?kieu=eq.tep&')) return []
      if (extra !== undefined) return extra
      if (path === '/data/ns_don_vi?select=ma_dv,ten,nhom_truong&order=ma_dv') return UNITS
      if (path.startsWith('/data/phieu_du_lieu?de_xuat_id=')) return state.tickets ?? []
      if (path === '/data/nguon_du_lieu?view=eq.kho_tai_san&select=view,nhan,phong_ban,cot,ca_nhan') return [KHO]
      if (path.startsWith('/data/nguon_du_lieu?view=eq.')) return []
      if (path === '/data/nguon_du_lieu?select=view,nhan,phong_ban,cot,ca_nhan&order=view') return [KHO, { ...KHO, view: 'ekg_ngan_sach' }, { ...KHO, view: 'mh_ncc' }]
      if (path === '/data/ekg_nguon?view=eq.kho_tai_san&select=trang_thai') return state.active ? [{ trang_thai: 'hoat-dong' }] : []
      if (path.startsWith('/data/ekg_nguon?select=')) return [{ view: 'mh_ncc', nhan: 'Nhà cung cấp', phong_ban: 'Phòng Mua hàng', trang_thai: 'cho-xac-nhan', goc: [] }]
      if (path === '/data/ekg_de_xuat?loai=eq.nguon&select=khoa_van_tay,ket_qua') {
        return [{ khoa_van_tay: 'nguon:mh_ncc', ket_qua: { decision: 'tra-lai', by: 'tp.mh', note: 'Thiếu cột mã số thuế', at: '2026-11-06T01:00:00Z' } }]
      }
      if (path === '/data/kho_tai_san?limit=50') return [{ ma_ts: 'TS-1', ten: 'Máy in', ncc_ghi_tay: 'An Phat', het_bao_hanh: '2027-01-01' }]
      if (path === '/data/kho_tai_san?limit=5000') return state.rows ?? [{ ma_ts: 'TS-1', ten: 'Máy in', ncc_ghi_tay: 'An Phat', het_bao_hanh: '2027-01-01' }]
      if (path === '/data/rpc/ekg_ban_do') return { sources: [], links: [], open: [{ id: 1, loai: 'gop', state: 'mo', unit: 'kho', title: 'Xác nhận nhà cung cấp: “An Phat” (Kho vận)', view: 'kho_tai_san' },
        { id: 2, loai: 'xung-dot', state: 'mo', unit: 'ktoan', title: 'Dữ liệu lệch: Số tài khoản của Ánh Dương', view: 'kt_dt' },
        { id: 3, loai: 'nguon', state: 'mo', unit: 'kho', title: 'Xác nhận nguồn dữ liệu: Tài sản (Kho vận)', view: 'kho_tai_san' }], state: {} }
      if (path === '/data/rpc/ekg_nguon_goc') return (opts.body as { p: { view: string } }).p.view === 'mh_ncc'
      if (path.startsWith('/data/nguon_ngoai?select=slug,ten,')) return [{ slug: 'doi_xe', ten: 'Danh sách xe', phong_ban: 'Đội xe',
        url: 'https://a.example/xe.csv', token: 'bi-mat', doc_luc: '2026-11-08T03:00:00Z', so_dong: 12, loi: null, loi_luc: null }]
      if (path === '/workflow/runtime/tasks/t1' && opts.method === 'POST') { state.completed = opts.body as FixtureState['completed']; return null }
      if (path === '/workflow/runtime/tasks/t1') return { id: 't1', name: 'Xác nhận nhà cung cấp', taskDefinitionKey: 'confirmMatch', processInstanceId: 'pi-1', processDefinitionId: state.taskDef, assignee: null }
      if (path === '/workflow/runtime/tasks/t1/identitylinks') return [{ type: 'candidate', group: 'tp-kho' }]
      if (path.startsWith('/workflow/form/form-data?taskId=')) return { formProperties: TASK_FORM }
      if (path === '/workflow/runtime/process-instances/pi-1/variables') return []
      throw new Error(`Unexpected gateway request: ${path}`)
    },
  } as unknown as AppDeps)
  t.after(() => app.close())
  const call = (url: string, payload?: Record<string, unknown>, method: HTTPMethods = 'POST') => app.inject({ method, url, headers: { authorization: 'Bearer test' }, ...(payload === undefined ? {} : { payload }) })
  return { state, call }
}

test('the map is for administrators, the board and unit heads; registration is for the system administrator only', async (t) => {
  const { state, call } = await fixture(t)
  assert.deepEqual((await call('/api/lien-thong/quyen', undefined, 'GET')).json(), { xem: true, banDo: true, quanTri: true, taoSo: false })
  state.user = { username: 'tp.kho', roles: ['nhan-vien', 'tp-kho'] }
  assert.deepEqual((await call('/api/lien-thong/quyen', undefined, 'GET')).json(), { xem: true, banDo: true, quanTri: false, taoSo: true })
  const map = await call('/api/lien-thong/ban-do', undefined, 'GET')
  assert.equal(map.statusCode, 200, map.body)
  assert.equal(map.json().open[0].unitName, 'Kho vận')
  // The map shows counts and department names, never a record value: open items keep only a fixed label per kind.
  assert.deepEqual(map.json().open.map((o: { title: string }) => o.title), ['Xác nhận nhà cung cấp', 'Dữ liệu lệch', 'Xác nhận nguồn dữ liệu: Tài sản (Kho vận)'])
  for (const roles of [['quan-tri-quy-trinh'], ['ban-giam-doc']]) {
    state.user = { username: 'x', roles }
    assert.equal((await call('/api/lien-thong/ban-do', undefined, 'GET')).statusCode, 200, roles[0])
  }
  state.user = { username: 'nv.kho', roles: ['nhan-vien'] }
  assert.deepEqual((await call('/api/lien-thong/quyen', undefined, 'GET')).json(), { xem: false, banDo: false, quanTri: false, taoSo: false })
  assert.equal((await call('/api/lien-thong/ban-do', undefined, 'GET')).statusCode, 403)
  state.extra = (path) => (path.includes('&phu_trach=eq.nv.kho') ? [{ slug: 'qua' }] : undefined)
  assert.deepEqual((await call('/api/lien-thong/quyen', undefined, 'GET')).json(), { xem: true, banDo: false, quanTri: false, taoSo: false }, 'the person named for a file opens the page')
  assert.equal((await call('/api/lien-thong/ban-do', undefined, 'GET')).statusCode, 403, 'but not the map')
  state.extra = undefined
  state.user = { username: 'tp.kho', roles: ['nhan-vien', 'tp-kho'] }
  for (const [url, method, body] of [['/api/admin/lien-thong/nguon', 'GET'], ['/api/admin/lien-thong/goi-y', 'POST', { view: 'kho_tai_san' }],
    ['/api/admin/lien-thong/nguon', 'POST', { view: 'kho_tai_san' }], ['/api/admin/lien-thong/nguon/kho_tai_san', 'PATCH', { goc: [] }],
    ['/api/admin/lien-thong/nguon/kho_tai_san', 'DELETE']] as [string, HTTPMethods, Record<string, unknown>?][]) {
    assert.equal((await call(url, body, method)).statusCode, 403, `${method} ${url}`)
  }
  assert.deepEqual(state.registered, [])
  assert.deepEqual(state.unregistered, [])
})

test('the administrator sees the registrations with a returned note, the catalog views not yet registered, and the units', async (t) => {
  const { call } = await fixture(t)
  const res = await call('/api/admin/lien-thong/nguon', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.deepEqual(body.sources.map((s: { view: string; trang_thai: string; returned?: { note: string } }) => [s.view, s.trang_thai, s.returned?.note]), [['mh_ncc', 'cho-xac-nhan', 'Thiếu cột mã số thuế']])
  assert.deepEqual(body.candidates.map((c: { view: string }) => c.view), ['kho_tai_san', 'mh_ncc'], 'a returned registration can be sent again; never a view of the graph itself')
  assert.deepEqual(body.candidates[0].columns.map((c: { name: string }) => c.name), ['ma_ts', 'ten', 'ncc_ghi_tay', 'het_bao_hanh'])
  assert.deepEqual(body.units, [{ code: 'kho', name: 'Kho vận', coTruong: true }, { code: 'mh', name: 'Phòng Mua hàng', coTruong: false }])
  assert.equal(body.concepts.Asset.concepts.find((c: { value: string }) => c.value === 'Asset.expiresAt').label, 'Ngày hết hạn')
  assert.deepEqual(body.links, [{ slug: 'doi_xe', view: 'ngoai_doi_xe', ten: 'Danh sách xe', phong_ban: 'Đội xe', url: 'https://a.example/xe.csv',
    coToken: true, kieu: 'link', donVi: null, phuTrach: null, docLuc: '2026-11-08T03:00:00Z', soDong: 12, loi: null, loiLuc: null }])
  assert.doesNotMatch(res.body, /bi-mat/, 'the token never leaves the server')
})

test('CSV links are added and read again by the system administrator only', async (t) => {
  const { state, call } = await fixture(t)
  state.user = { username: 'tp.kho', roles: ['nhan-vien', 'tp-kho'] }
  assert.equal((await call('/api/admin/lien-thong/csv', { ten: 'X', phong_ban: 'Y', url: 'https://a.example/x.csv' })).statusCode, 403)
  assert.equal((await call('/api/admin/lien-thong/csv/doi_xe/lam-moi', {})).statusCode, 403)
  assert.ok(!state.paths.some((p) => p.path.includes('nguon_ngoai')), 'nothing read or written before the role check')
})

test('a proposal reads 50 rows for their shapes and hands the mapper no value; only catalog views are asked about', async (t) => {
  const { state, call } = await fixture(t)
  const res = await call('/api/admin/lien-thong/goi-y', { view: 'kho_tai_san' })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json().nguon, 'ai')
  assert.ok(res.json().shapes.het_bao_hanh, 'the shapes come back for the edit table')
  assert.equal(JSON.stringify(state.mapped).includes('An Phat'), false)
  assert.equal((await call('/api/admin/lien-thong/goi-y', { view: 'ekg_ngan_sach' })).statusCode, 400)
  assert.equal((await call('/api/admin/lien-thong/goi-y', { view: 'x;drop' })).statusCode, 400)
  assert.equal((await call('/api/admin/lien-thong/goi-y', { view: 'khong_co' })).statusCode, 404)
})

test('a registration is checked, saved as pending with what the head will read, and sent to the unit head; an active view waits', async (t) => {
  const { state, call } = await fixture(t)
  const body = { view: 'kho_tai_san', thuc_the: 'Asset', khoa: 'ma_ts', goc: [], don_vi: 'kho', nguon: 'ai', ly_do: 'Theo tên cột',
    khai_niem: { ten: 'Asset.name', ncc_ghi_tay: 'Asset.vendorName', het_bao_hanh: 'Asset.expiresAt' } }
  const res = await call('/api/admin/lien-thong/nguon', body)
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json(), { id: 11, view: 'kho_tai_san', state: 'cho-xac-nhan' })
  const [{ entry, group }] = state.registered
  assert.equal(group, 'tp-kho')
  assert.equal(state.registered[0].by, undefined, 'the administrator registers, the head still confirms')
  const { noi_dung, ...saved } = entry
  assert.deepEqual(saved, { view: 'kho_tai_san', khoa: 'ma_ts', thuc_the: 'Asset', khai_niem: body.khai_niem, goc: [],
    nhan: 'Tài sản', phong_ban: 'Kho vận', don_vi: 'kho', ca_nhan: false })
  assert.equal(noi_dung.title, 'Xác nhận nguồn dữ liệu: Tài sản (Kho vận)')
  assert.equal(noi_dung.unitName, 'Kho vận')
  assert.deepEqual(noi_dung.mapping.map((m) => [m.column, m.conceptLabel, m.key]), [['ma_ts', null, true], ['ten', 'Tên', false],
    ['ncc_ghi_tay', 'Tên nhà cung cấp (ghi tay)', false], ['het_bao_hanh', 'Ngày hết hạn', false]])
  assert.equal(JSON.stringify(noi_dung).includes('An Phat'), false, 'shapes only, never a value')
  state.active = true
  assert.equal((await call('/api/admin/lien-thong/nguon', body)).statusCode, 409)
  assert.equal(state.registered.length, 1)
})

test('a registration whose rows the sync could not read is refused with the first line, nothing registered', async (t) => {
  const { state, call } = await fixture(t)
  state.rows = [{ ma_ts: 'TS-1', ten: 'Máy in', ncc_ghi_tay: '', het_bao_hanh: '31/02/2027' }, { ma_ts: 'TS-1', ten: 'Máy chiếu', ncc_ghi_tay: '', het_bao_hanh: '' }]
  const res = await call('/api/admin/lien-thong/nguon', { view: 'kho_tai_san', thuc_the: 'Asset', khoa: 'ma_ts', goc: [], don_vi: 'kho',
    khai_niem: { ten: 'Asset.name', het_bao_hanh: 'Asset.expiresAt' } })
  assert.equal(res.statusCode, 400)
  assert.equal(res.json().message, 'Dữ liệu chưa dùng được: Dòng 2: ngày hết hạn "31/02/2027" không phải ngày thật (viết 31/12/2026 hoặc 2026-12-31) (và 1 lỗi khác)')
  assert.deepEqual(state.registered, [])
})

test('a registration names a key column, one concept per column of its kind, master values among them, and a unit with a head', () => {
  const ctx = { source: KHO, units: UNITS }
  const ok = { thuc_the: 'Asset', khoa: 'ma_ts', khai_niem: { ten: 'Asset.name', het_bao_hanh: 'Asset.expiresAt', ncc_ghi_tay: '' }, goc: ['Asset.name'], don_vi: 'kho' }
  assert.deepEqual(checkEntry(ok, ctx).khai_niem, { ten: 'Asset.name', het_bao_hanh: 'Asset.expiresAt' }, 'an empty choice is no concept')
  const bad = (over: Record<string, unknown>, re: RegExp) => assert.throws(() => checkEntry({ ...ok, ...over }, ctx), (e: unknown) => (e as HttpError).status === 400 && re.test((e as Error).message), re as unknown as string)
  bad({ thuc_the: 'Thing' }, /mỗi dòng của dữ liệu là gì/)
  bad({ thuc_the: 'constructor' }, /Hãy chọn mỗi dòng của dữ liệu là gì/)
  bad({ khoa: 'khong_co' }, /Cột để nhận ra từng dòng/)
  bad({ khai_niem: { khong_co: 'Asset.name' } }, /không có cột/)
  bad({ khai_niem: { ten: 'Vendor.name' } }, /không thuộc loại/)
  bad({ khai_niem: { ten: 'Asset.name', ncc_ghi_tay: 'Asset.name' } }, /hai cột/)
  bad({ goc: ['Asset.purchasedAt'] }, /Giá trị gốc/)
  bad({ don_vi: 'mh' }, /trưởng/)
  bad({ don_vi: 'khong-co' }, /trưởng/)
  // A key's value becomes the record's label, shown whole: never a contact value (only its last 3 characters may show).
  const ns = { source: { ...KHO, cot: { ma_cb: col('Mã cán bộ', 1), sdt: col('Số điện thoại', 2) } }, units: UNITS }
  const person = { thuc_the: 'Person', khoa: 'sdt', khai_niem: { ma_cb: 'Person.id', sdt: 'Person.phone' }, goc: [], don_vi: 'kho' }
  assert.throws(() => checkEntry(person, ns), (e: unknown) => (e as HttpError).status === 400 && (e as Error).message === 'Cột để nhận ra từng dòng không được là số điện thoại, email hay số tài khoản')
  assert.equal(checkEntry({ ...person, khoa: 'ma_cb' }, ns).khoa, 'ma_cb')
  const ktDt = { source: { ...KHO, cot: { mst: col('Mã số thuế', 1), ma_so: col('Mã số', 2) } }, units: UNITS }
  assert.throws(() => checkEntry({ thuc_the: 'Vendor', khoa: 'mst', khai_niem: { mst: 'Vendor.taxCode', ma_so: ['Vendor.taxCode'] }, goc: [], don_vi: 'kho' }, ktDt),
    (e: unknown) => (e as HttpError).status === 400 && (e as Error).message === 'Nghĩa của cột "ma_so" không hợp lệ')
})

test('master values of an active source change without a confirmation; undoing an unknown registration is 404', async (t) => {
  const { state, call } = await fixture(t)
  assert.equal((await call('/api/admin/lien-thong/nguon/mh_ncc', { goc: ['Vendor.taxCode'] }, 'PATCH')).statusCode, 200)
  assert.equal(state.touches, 1, 'the next sync recomputes who is asked to fix a conflict')
  assert.equal((await call('/api/admin/lien-thong/nguon/kho_tai_san', { goc: ['Vendor.taxCode'] }, 'PATCH')).statusCode, 409)
  assert.equal((await call('/api/admin/lien-thong/nguon/mh_ncc', { goc: ['x'] }, 'PATCH')).statusCode, 400)
  assert.equal((await call('/api/admin/lien-thong/nguon/kho_tai_san', undefined, 'DELETE')).statusCode, 200)
  assert.equal((await call('/api/admin/lien-thong/nguon/khong_co', undefined, 'DELETE')).statusCode, 404)
  assert.deepEqual(state.unregistered, ['kho_tai_san', 'khong_co'])
})

test('the proposal behind a confirmation task is for whoever may handle the task, and only for that process', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'tp.kho', roles: ['tp-kho'] } })
  state.proposal = { id: 7, loai: 'gop', trang_thai: 'mo', don_vi: 'kho', ket_qua: null, noi_dung: { title: 'Xác nhận nhà cung cấp: “Phan mem Van Khe” (Kho vận)', candidates: [] } }
  const res = await call('/api/tasks/t1/lien-thong', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json(), { id: 7, loai: 'gop', state: 'mo', title: 'Xác nhận nhà cung cấp: “Phan mem Van Khe” (Kho vận)', candidates: [] })
  state.user = { username: 'nv.kho', roles: ['nhan-vien'] }
  assert.equal((await call('/api/tasks/t1/lien-thong', undefined, 'GET')).statusCode, 403)
  state.user = { username: 'tp.kho', roles: ['tp-kho'] }
  state.taskDef = 'mua-sam:1:1'
  assert.equal((await call('/api/tasks/t1/lien-thong', undefined, 'GET')).statusCode, 404)
})

test('a conflict tells how each value is corrected and when it was read; when that cannot be read the step still opens (D75, H39)', async (t) => {
  let down = false
  const extra = (path: string) => {
    if (down && path.startsWith('/data/nguon_ghi')) throw new Error('down')
    if (path === '/data/nguon_ngoai?slug=in.(doi_xe)&select=slug,kieu,doc_luc') return [{ slug: 'doi_xe', kieu: 'tep', doc_luc: '2026-11-08T03:00:00Z' }]
    if (path === '/data/nguon_ghi?view=in.(kt_dt,ngoai_doi_xe,mh_ncc)&select=view,dia_chi') return [{ view: 'mh_ncc', dia_chi: 'https://mh.example/nhan' }]
    if (path === '/data/rpc/ekg_state') return { version: 1, syncedAt: '2026-11-09T01:00:00Z' }
    return undefined
  }
  const members = ['kt_dt', 'ngoai_doi_xe', 'mh_ncc'].map((view) => ({ view, value: view }))
  const { call } = await fixture(t, { extra, proposal: { id: 9, loai: 'xung-dot', trang_thai: 'mo', noi_dung: { title: 'x', members } }, user: { username: 'tp.kho', roles: ['tp-kho'] } })
  const res = await call('/api/tasks/t1/lien-thong', undefined, 'GET')
  assert.deepEqual(res.json().members, [{ ...members[0], muc: 'tu-doc', docLuc: '2026-11-09T01:00:00Z' }, { ...members[1], muc: 'tep', docLuc: '2026-11-08T03:00:00Z' }, { ...members[2], muc: 'ghi', docLuc: '2026-11-09T01:00:00Z' }])
  assert.doesNotMatch(res.body, /mh\.example/, 'the receive address never leaves')
  down = true
  assert.deepEqual((await call('/api/tasks/t1/lien-thong', undefined, 'GET')).json().members, members)
})

test('the rows of a unit\'s own software open for its head only, and never people\'s data (H40)', async (t) => {
  let reg: Record<string, unknown> | null = { nhan: 'Tài sản', phong_ban: 'Kho vận', don_vi: 'kho', ca_nhan: false, khoa: 'ma_ts', thuc_the: 'Asset', khai_niem: { ten: 'Asset.name' } }
  const extra = (path: string) => (path.startsWith('/data/ekg_nguon?view=eq.kho_tai_san&trang_thai=eq.hoat-dong') ? reg ? [reg] : [] : undefined)
  const { state, call } = await fixture(t, { extra, user: { username: 'tp.kho', roles: ['tp-kho'] } })
  const ask = () => call('/api/lien-thong/nguon/kho_tai_san/du-lieu', undefined, 'GET')
  const res = await ask()
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual([res.json().ten, res.json().cotNhanRa, res.json().rows.length, res.json().rows[0][0]], ['Tài sản', 'ma_ts', 1, 'TS-1'])
  for (const roles of [['nhan-vien'], ['ban-giam-doc'], ['quan-tri-he-thong'], ['tp-mh']]) {
    state.user = { username: 'x', roles }
    assert.equal((await ask()).statusCode, 403, roles[0])
  }
  state.user = { username: 'tp.kho', roles: ['tp-kho'] }
  reg = { ...reg, ca_nhan: true }
  assert.equal((await ask()).statusCode, 403, 'people\'s data stays in the software of the unit')
  reg = null
  assert.equal((await ask()).statusCode, 403, 'a source nobody confirmed')
  assert.equal((await call('/api/lien-thong/nguon/ekg_ngan_sach/du-lieu', undefined, 'GET')).statusCode, 400)
  assert.equal(state.paths.filter((x) => x.path === '/data/kho_tai_san?limit=5000').length, 1, 'nothing is read for a refusal')
})

test('a ticket proposal tells whether the caller heads the source owner and whether "áp ngay" is on', async (t) => {
  let on = false
  let owner = 'kho'
  const extra = (path: string) => {
    if (path === '/data/ekg_nguon?view=eq.kho_tai_san&select=don_vi') return [{ don_vi: owner }]
    if (path === '/data/nguon_ghi?view=eq.kho_tai_san&select=ap_ngay') return on ? [{ ap_ngay: true }] : []
    if (path === '/data/nguon_du_lieu?view=eq.kho_tai_san&select=cot') return [{ cot: KHO.cot }]
    return undefined
  }
  const proposal = { id: 42, loai: 'phieu', trang_thai: 'cho-xac-nhan',
    noi_dung: { title: 'Xác nhận thay đổi dữ liệu', buoc: 'confirmTicket', phieu: { id: 42, view: 'kho_tai_san', khoa: { cot: 'ma_ts', giaTri: 'TS-9' } } } }
  const { call } = await fixture(t, { extra, proposal, user: { username: 'tp.kho', roles: ['tp-kho'] } })
  const first = (await call('/api/tasks/t1/lien-thong', undefined, 'GET')).json()
  assert.equal(first.laChu, true)
  assert.equal(first.apNgay, false)
  assert.deepEqual(first.phieu.khoa, { cot: 'ma_ts', nhan: 'Mã tài sản', giaTri: 'TS-9' })
  on = true
  owner = 'mh'
  const second = await call('/api/tasks/t1/lien-thong', undefined, 'GET')
  assert.equal(second.statusCode, 200)
  assert.deepEqual([second.json().laChu, second.json().apNgay], [false, true])
})

test('a confirmation task is checked against its proposal before it completes; a task of another process is not', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'tp.kho', name: 'Trưởng kho', roles: ['tp-kho'] } })
  state.checkError = new HttpError(400, 'Hãy chọn một nhà cung cấp trong danh sách gợi ý')
  assert.equal((await call('/api/tasks/t1', { values: { decision: 'dong-y', ungVien: 'Vendor:mst:1' } })).statusCode, 400)
  assert.equal(state.completed, undefined, 'nothing completed')
  state.checkError = null
  const ok = await call('/api/tasks/t1', { values: { decision: 'dong-y', ungVien: 'Vendor:mst:9900100001' } })
  assert.equal(ok.statusCode, 200, ok.body)
  assert.deepEqual(state.checked.map((c) => [c.task.id, c.values.ungVien]), [['t1', 'Vendor:mst:1'], ['t1', 'Vendor:mst:9900100001']])
  assert.ok(state.completed!.variables.some((v) => v.name === 'lastApprover' && v.value === 'tp.kho'), 'the worker reads who decided')
  state.taskDef = 'mua-sam:1:1'
  state.completed = undefined
  assert.equal((await call('/api/tasks/t1', { values: { decision: 'duyet' } })).statusCode, 200)
  assert.ok(state.completed)
  assert.equal(state.checked.length, 2, 'only the system process is checked')
})

// A file source of Kho vận (mức 1): its head registers it like the administrator; another head may not.
const QUA = { view: 'ngoai_qua', nhan: 'Quà tặng', phong_ban: 'Kho vận', ca_nhan: true, cot: { ma: col('Mã', 1), ten: col('Tên', 2) } }
const fileExtra = (path: string) => {
  if (path === '/data/nguon_ngoai?slug=eq.qua&kieu=eq.tep&select=don_vi') return [{ don_vi: 'kho' }]
  if (path === '/data/nguon_du_lieu?view=eq.ngoai_qua&select=view,nhan,phong_ban,cot,ca_nhan') return [QUA]
  if (path === '/data/ekg_nguon?view=eq.ngoai_qua&select=trang_thai') return []
  if (path === '/data/ngoai_qua?limit=50' || path === '/data/ngoai_qua?limit=5000') return [{ ma: 'Q1', ten: 'Bình giữ nhiệt' }]
  return undefined
}

test('a unit head registers a file source of their own unit, owned by that unit whatever the form says; another head may not', async (t) => {
  const { state, call } = await fixture(t, { extra: fileExtra, user: { username: 'tp.kho', roles: ['nhan-vien', 'tp-kho'] } })
  assert.equal((await call('/api/admin/lien-thong/goi-y', { view: 'ngoai_qua' })).statusCode, 200)
  const sent = await call('/api/admin/lien-thong/nguon', { view: 'ngoai_qua', thuc_the: 'Category', khoa: 'ma', khai_niem: { ma: 'Category.code', ten: 'Category.name' }, don_vi: 'mh' })
  assert.equal(sent.statusCode, 200, sent.body)
  assert.deepEqual([state.registered[0].entry.don_vi, state.registered[0].group, state.registered[0].by], ['kho', 'tp-kho', 'tp.kho'], 'their own word is the confirmation')
  assert.equal(sent.json().state, 'hoat-dong')
  state.user = { username: 'tp.mh', roles: ['nhan-vien', 'tp-mh'] }
  assert.equal((await call('/api/admin/lien-thong/goi-y', { view: 'ngoai_qua' })).statusCode, 403)
  assert.equal((await call('/api/admin/lien-thong/goi-y', { view: 'kho_tai_san' })).statusCode, 403)
})

test('file routes: a person with no unit to answer for previews nothing; a bad name is refused before any read', async (t) => {
  const { call, state } = await fixture(t, { user: { username: 'nv.kho', roles: ['nhan-vien'] }, extra: (path) => (path.startsWith('/data/nguon_ngoai?kieu=eq.tep') || path.startsWith('/data/ekg_nguon?view=like') || path.startsWith('/data/nguon_ngoai_ban?') ? [] : undefined) })
  const mine = (await call('/api/lien-thong/cua-toi', undefined, 'GET')).json()
  assert.deepEqual([mine.nguon, mine.donVi, mine.nhanSu, Object.keys(mine.concepts)], [[], [], [], ['Person', 'Vendor', 'Category', 'Asset']])
  assert.equal((await call('/api/lien-thong/tep/xem-truoc', { csv: 'a\n1\n' })).statusCode, 403)
  assert.equal((await call('/api/lien-thong/tep/xem-truoc', { slug: 'qua', csv: 'a\n1\n' })).statusCode, 403)
  const before = state.paths.length
  assert.equal((await call('/api/lien-thong/tep/..%2Fx/mau', undefined, 'GET')).statusCode, 400)
  assert.equal(state.paths.length, before)
  state.user = { username: 'tp.kho', roles: ['nhan-vien', 'tp-kho'] }
  const p = await call('/api/lien-thong/tep/xem-truoc', { csv: 'Mã,Tên\nQ1,Bình\n' })
  assert.equal(p.statusCode, 200, p.body)
  assert.deepEqual([p.json().soDong, p.json().problems, p.json().parsed], [1, [], undefined])
})

const FILE = { ten: 'Quà tặng', don_vi: 'kho', csv: 'Mã,Tên\nQ1,Bình\nQ2,Ấm\n' }
const MEANING = { thuc_the: 'Category', khoa: 'ma', khai_niem: { ma: 'Category.code', ten: 'Category.name' }, goc: [], nguon: 'ai', ly_do: 'Theo tên cột' }
const newFile = (path: string, opts?: GwOptions) => (path === '/data/rpc/nguon_ngoai_nap' ? 2 : path === '/data/nguon_ngoai' && opts?.method === 'POST' ? null : path === '/data/nguon_ngoai_ban' ? null
  : path.startsWith('/data/nguon_ngoai?slug=') || path.startsWith('/data/nguon_ngoai_ban?') ? [] : undefined)

test('a file not stored yet: what its columns mean is proposed from names and shapes, with the rows that would not pass', async (t) => {
  const { state, call } = await fixture(t, { extra: newFile, user: { username: 'tp.kho', roles: ['tp-kho'] } })
  const res = await call('/api/lien-thong/tep/goi-y', { ten: 'Tài sản', don_vi: 'kho', csv: 'Mã TS,Tên\n"T1",Máy in\nT1,Máy chiếu\n' })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual([res.json().khoa, res.json().thuc_the, res.json().don_vi], ['ma_ts', 'Asset', 'kho'])
  assert.deepEqual(res.json().problems, ['Dòng 3: “T1” ở cột “Mã TS” đã có ở dòng 2'])
  assert.equal(JSON.stringify(state.mapped).includes('Máy in'), false, 'no value reaches the model')
  assert.equal(state.paths.some((p) => p.path.includes('nguon_ngoai_nap')), false)
  assert.equal((await call('/api/lien-thong/tep/goi-y', { ten: 'x', don_vi: 'mh', csv: 'a\n1\n' })).statusCode, 403, 'another unit')
})

test('a new file and its meaning go in together: checked first, stored, registered and confirmed by the head who sent it', async (t) => {
  const { state, call } = await fixture(t, { extra: newFile, user: { username: 'tp.kho', roles: ['tp-kho'] } })
  const bad = await call('/api/lien-thong/tep', { ...FILE, dang_ky: { ...MEANING, khoa: 'khong_co' } })
  assert.equal(bad.statusCode, 400, bad.body)
  const twice = await call('/api/lien-thong/tep', { ...FILE, csv: 'Mã,Tên\nQ1,Bình\nQ1,Ấm\n', dang_ky: MEANING })
  assert.match(twice.json().message, /đã có ở dòng 2/)
  assert.equal(state.paths.some((p) => p.path.includes('nguon_ngoai_nap')), false, 'a refused file stores nothing')
  const res = await call('/api/lien-thong/tep', { ...FILE, dang_ky: MEANING })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual([res.json().view, res.json().rows, res.json().dangKy], ['ngoai_qua_tang', 2, 'hoat-dong'])
  const [r] = state.registered
  assert.deepEqual([r.entry.view, r.entry.don_vi, r.entry.nhan, r.group, r.by], ['ngoai_qua_tang', 'kho', 'Quà tặng', 'tp-kho', 'tp.kho'])
  state.registerError = new Error('down')
  assert.equal((await call('/api/lien-thong/tep', { ...FILE, dang_ky: MEANING })).json().dangKy, 'chua-dang-ky', 'the file is in; the page says what is left')
  state.registerError = undefined
  state.user = ADMIN
  assert.equal((await call('/api/lien-thong/tep', { ...FILE, dang_ky: MEANING })).json().dangKy, 'cho-xac-nhan')
  assert.equal((await call('/api/lien-thong/tep', FILE)).json().dangKy, 'chua-dang-ky')
})

test('a ticket carries the step a viewer may do on it, never its process id', async (t) => {
  const extra = (path: string, opts?: GwOptions) => (path === '/workflow/query/tasks' ? { data: (opts!.body as { candidateGroupIn?: string[] }).candidateGroupIn?.includes('tp-kho')
    ? [{ id: 'tk-1', processInstanceId: 'pi-1', taskDefinitionKey: 'confirmTicket' }, { id: 'tk-2', processInstanceId: 'pi-2', taskDefinitionKey: 'applyFile' }] : [] } : undefined)
  const { state, call } = await fixture(t, { extra, phieu: [{ id: 1, trangThai: 'cho-xac-nhan', pid: 'pi-1' }, { id: 2, trangThai: 'dang-ap-dung', pid: 'pi-2' }, { id: 3, trangThai: 'da-khop', pid: 'pi-1' }, { id: 4, trangThai: 'cho-xac-nhan', pid: null }] })
  state.user = { username: 'tp.kho', roles: ['tp-kho'] }
  const res = await call('/api/lien-thong/phieu', undefined, 'GET')
  assert.deepEqual(res.json().nguon[0].phieu.map((p: { viecId?: string }) => p.viecId), ['tk-1', 'tk-2', undefined, undefined])
  assert.equal(res.body.includes('pi-'), false)
  state.user = { username: 'bgd', roles: ['ban-giam-doc'] }
  assert.ok((await call('/api/lien-thong/phieu', undefined, 'GET')).json().nguon[0].phieu.every((p: { viecId?: string }) => p.viecId === undefined))
})

async function fakeClamd(t: TestContext, reply: string) {
  const { createServer } = await import('node:net')
  const s = createServer((sock) => sock.on('data', (d) => { if (d.subarray(-4).equals(Buffer.alloc(4))) sock.end(reply + '\0') }))
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r))
  process.env.SCAN_URL = `tcp://127.0.0.1:${(s.address() as { port: number }).port}`
  t.after(() => { s.close(); delete process.env.SCAN_URL })
}

test('POST /api/lien-thong/tep: a CSV the scanner flags is refused before anything is read or saved', async (t) => {
  const { state, call } = await fixture(t)
  await fakeClamd(t, 'stream: Fake.Sig FOUND')
  const before = state.paths.length
  const res = await call('/api/lien-thong/tep', { ten: 'Quà', don_vi: 'kho', csv: 'Mã,Tên\nQ1,Bình\n' })
  assert.equal(res.statusCode, 422)
  assert.match(res.json().message ?? res.body, /mã độc/)
  assert.equal(state.paths.length, before)
})

test('tickets are for whoever sees the map, scoped by the viewer; "áp ngay" goes to the service with the caller; the address is the administrator\'s', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'tp.kho', roles: ['tp-kho'], token: 'user' } })
  const list = await call('/api/lien-thong/phieu', undefined, 'GET')
  assert.equal(list.statusCode, 200, list.body)
  assert.deepEqual(state.viewer, { leader: false, heads: ['kho'], admin: false })
  assert.equal((await call('/api/lien-thong/nguon/mh_ncc/ap-ngay', { apNgay: true }, 'PUT')).statusCode, 200)
  assert.deepEqual(state.apNgay, { view: 'mh_ncc', on: true, by: 'tp.kho' })
  assert.equal((await call('/api/lien-thong/nguon/Bad%20View/ap-ngay', { apNgay: true }, 'PUT')).statusCode, 400)
  assert.equal((await call('/api/admin/lien-thong/nguon/mh_ncc/dich', { diaChi: 'https://x', khoaBiMat: 'k' }, 'PUT')).statusCode, 403)
  state.user = { username: 'nv.kho', roles: ['nhan-vien'] }
  assert.equal((await call('/api/lien-thong/phieu', undefined, 'GET')).statusCode, 403)
})

test('the administrator sets the receive address; the secret is never logged or returned', async (t) => {
  const { state, call } = await fixture(t)
  const res = await call('/api/admin/lien-thong/nguon/mh_ncc/dich', { diaChi: 'https://mh.example/nhan', khoaBiMat: 'khoa-bi-mat-16-ky-tu' }, 'PUT')
  assert.deepEqual(res.json(), { view: 'mh_ncc', coDiaChi: true })
  assert.equal(state.dich!.body.khoaBiMat, 'khoa-bi-mat-16-ky-tu')
})

test('an open conflict on the map carries its ticket\'s code, state and whether it is late, as the ticket list does', async (t) => {
  const { call } = await fixture(t, { tickets: [{ id: 4, de_xuat_id: 2, trang_thai: 'dang-ap-dung', tao_luc: '2020-01-01T00:00:00Z' }] })
  const open = (await call('/api/lien-thong/ban-do', undefined, 'GET')).json().open as { id: number; phieu: unknown }[]
  assert.deepEqual(open.find((o) => o.id === 2)!.phieu, { id: 4, ma: 'PT-000004', trangThai: 'dang-ap-dung', quaHan: true })
  assert.equal(open.find((o) => o.id === 1)!.phieu, null)
})

test('an open item on the map carries its age, who handles it, and a task id only for a viewer who can act on it; the process id never leaves', async (t) => {
  const OPEN = { sources: [], links: [], state: {}, open: [
    { id: 1, loai: 'gop', state: 'mo', unit: 'kho', title: 'x', view: 'kho_tai_san', taoLuc: '2026-11-01T00:00:00Z', pid: 'pi-1' },
    { id: 2, loai: 'xung-dot', state: 'mo', unit: 'quan-tri-he-thong', title: 'x', view: 'kt_dt', taoLuc: '2026-11-02T00:00:00Z', pid: 'pi-2' },
    { id: 3, loai: 'nguon', state: 'cho-kiem-tra', unit: 'kho', title: 'x', view: 'kho_tai_san', taoLuc: '2026-11-03T00:00:00Z', pid: 'pi-3' },
    { id: 4, loai: 'gop', state: 'mo', unit: '', title: 'x', view: 'kho_tai_san', taoLuc: '2026-11-04T00:00:00Z', pid: null }] }
  const TASKS = [{ id: 'tk-1', processInstanceId: 'pi-1', taskDefinitionKey: 'confirmMatch', candidate: 'tp-kho' },
    { id: 'tk-2', processInstanceId: 'pi-2', taskDefinitionKey: 'resolveConflict', candidate: 'quan-tri-he-thong' },
    { id: 'tk-3', processInstanceId: 'pi-3', taskDefinitionKey: 'confirmSource', candidate: 'tp-kho' },
    { id: 'tk-9', processInstanceId: 'pi-1', taskDefinitionKey: 'confirmTicket', candidate: 'tp-kho' }]
  const queries: Record<string, unknown>[] = []
  const extra = (path: string, opts?: GwOptions) => {
    if (path === '/data/rpc/ekg_ban_do') return OPEN
    if (path === '/workflow/query/tasks') {
      const b = opts!.body as { candidateGroupIn?: string[]; assignee?: string; candidateUser?: string }
      queries.push(b)
      return { data: TASKS.filter((k) => b.candidateGroupIn?.includes(k.candidate)) }
    }
  }
  const { state, call } = await fixture(t, { extra })
  const open = async () => (await call('/api/lien-thong/ban-do', undefined, 'GET')).json().open as Array<Record<string, unknown>>
  state.user = { username: 'tp.kho', roles: ['nhan-vien', 'tp-kho'] }
  let rows = await open()
  assert.deepEqual(rows.map((o) => [o.id, o.nguoiXuLy, o.viecId]), [[1, 'Trưởng Kho vận', 'tk-1'], [2, 'Quản trị hệ thống', undefined], [3, 'Trưởng Kho vận', undefined], [4, 'Chưa giao', undefined]],
    'a candidate gets the id; the admin item, a waiting check and a later step (confirmTicket) do not')
  assert.ok(rows.every((o) => !('pid' in o) && typeof o.taoLuc === 'string'), 'the process id never reaches the client')
  assert.ok(!JSON.stringify(rows).includes('pi-'), 'no process id anywhere')
  assert.deepEqual(rows.map((o) => o.unit), ['kho', '', 'kho', ''])
  assert.ok(queries.every((q) => q.processDefinitionKey === 'xac-nhan-lien-thong' && q.withoutCategory === true) && queries.length === 3, 'three queries, restricted to the liên thông process')
  // Someone who sees the map but is no candidate of these tasks (the board) gets no task id.
  state.user = { username: 'bgd', roles: ['ban-giam-doc'] }
  rows = await open()
  assert.ok(rows.every((o) => o.viecId === undefined), 'no task id for a viewer outside the candidate groups')
  // The system administrator gets the admin item.
  state.user = ADMIN
  rows = await open()
  assert.deepEqual(rows.map((o) => o.viecId), [undefined, 'tk-2', undefined, undefined])
})

test('when the task lookup fails the map still answers, without task ids', async (t) => {
  const { state, call } = await fixture(t, { extra: (path: string) => {
    if (path === '/data/rpc/ekg_ban_do') return { sources: [], links: [], state: {}, open: [{ id: 1, loai: 'gop', state: 'mo', unit: 'kho', title: 'x', view: 'kho_tai_san', taoLuc: '2026-11-01T00:00:00Z', pid: 'pi-1' }] }
    if (path === '/workflow/query/tasks') throw new Error('flowable down')
  } })
  state.user = { username: 'tp.kho', roles: ['nhan-vien', 'tp-kho'] }
  const res = await call('/api/lien-thong/ban-do', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const [o] = res.json().open
  assert.equal(o.viecId, undefined)
  assert.equal(o.nguoiXuLy, 'Trưởng Kho vận')
  assert.equal(o.pid, undefined)
})

test('the source list carries the data dictionary, or null when the process list cannot be read', async (t) => {
  const BPMN = '<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"><process id="p"/></definitions>'
  const ok = (state: FixtureState) => (path: string) => {
    if (path.startsWith('/workflow/repository/process-definitions?latest=true')) return { data: [{ id: 'p:1:2', key: 'p', name: 'P' }] }
    if (path.startsWith('/workflow/repository/process-definitions/p%3A1%3A2/resourcedata')) return BPMN
    if (path === '/data/dinh_muc_con_lai?select=don_vi,da_duyet') return [{ don_vi: 'kho', da_duyet: 5 }]
    if (path === '/data/ekg_ngan_sach?select=don_vi,da_duyet') return [{ don_vi: 'kho', da_duyet: 4 }]
    if (path === '/data/rpc/ekg_state') return { syncedAt: state.synced ?? null }
  }
  const { state, call } = await fixture(t)
  state.extra = ok(state)
  const body = (await call('/api/admin/lien-thong/nguon', undefined, 'GET')).json()
  assert.ok(Array.isArray(body.tuDien.khaiNiem))
  assert.deepEqual(body.tuDien.nganSach, [{ donVi: 'kho', tenDonVi: 'Kho vận', soGhi: 5, doThi: 4, khop: false }])
  assert.equal(body.tuDien.dongBoLuc, null)
  state.synced = '2026-11-10T01:00:00Z'
  assert.equal((await call('/api/admin/lien-thong/nguon', undefined, 'GET')).json().tuDien.dongBoLuc, state.synced)
  state.extra = (path) => { if (path.startsWith('/workflow/repository/process-definitions?')) throw new Error('down') }
  const failed = (await call('/api/admin/lien-thong/nguon', undefined, 'GET')).json()
  assert.equal(failed.tuDien, null)
  assert.equal(failed.sources.length, 1)
  state.extra = (path) => { if (path === '/data/ekg_ngan_sach?select=don_vi,da_duyet') throw new Error('down'); return ok(state)(path) }
  const noBudget = (await call('/api/admin/lien-thong/nguon', undefined, 'GET')).json()
  assert.equal(noBudget.tuDien.nganSach, null)
  assert.ok(Array.isArray(noBudget.tuDien.khaiNiem))
})

test('the rows of a file are for the head of its unit and for whoever sent the version in use, nobody else', async (t) => {
  const file = { slug: 'qua', ten: 'Quà tặng', phong_ban: 'Kho vận', don_vi: 'kho', phu_trach: 'nv.kho', doc_luc: '2026-11-10T03:00:00Z', so_dong: 1 }
  const versions = [{ slug: 'qua', so: 1, tai_boi: 'tp.kho.cu' }]
  const extra = (path: string) => {
    if (path.startsWith('/data/nguon_ngoai?kieu=eq.tep&select=slug,ten')) return [file]
    if (path.startsWith('/data/nguon_ngoai_ban?')) return versions
    if (path.startsWith('/data/ekg_nguon?view=like.ngoai_')) return [{ view: 'ngoai_qua', trang_thai: 'hoat-dong' }]
    if (path.startsWith('/data/ekg_nguon?view=eq.ngoai_qua')) return [{ thuc_the: 'Asset', ['kh' + 'oa']: 'ma', khai_niem: { ten: 'Asset.name' } }]
    if (path.startsWith('/data/nguon_du_lieu?view=')) return [{ view: 'ngoai_qua', cot: { so_luong: col('Số lượng', 3), ma: col('Mã', 1), ten: col('Tên', 2) } }]
    if (path === '/data/ngoai_qua?limit=5000') return [{ ma: 'Q1', ten: 'Bình', so_luong: '1.250' }]
    if (path.startsWith('/data/ns_can_bo?')) return path.includes('ma_cb=eq.') ? [{ ho_ten: 'Trần Quốc Bảo' }] : []
    if (path.startsWith('/workflow/repository/process-definitions')) return { data: [], total: 0 }
    return undefined
  }
  const { state, call } = await fixture(t, { extra, user: { username: 'tp.kho', roles: ['nhan-vien', 'tp-kho'] } })
  const url = '/api/lien-thong/tep/qua/du-lieu'
  const res = await call(url, undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual([res.json().columns.map((c: { label: string }) => c.label), res.json().rows, res.json().nguoiTai, res.json().quyTrinh], [['Mã', 'Tên', 'Số lượng'], [['Q1', 'Bình', '1.250']], 'Trần Quốc Bảo', []])
  const list = async () => (await call('/api/lien-thong/cua-toi', undefined, 'GET')).json().nguon.map((n: { xemDuoc: boolean }) => n.xemDuoc)
  assert.deepEqual(await list(), [true])
  // Named to send the next version: not shown what somebody else sent, until it is their own.
  state.user = { username: 'nv.kho', roles: ['nhan-vien'] }
  assert.deepEqual([(await call(url, undefined, 'GET')).statusCode, await list()], [403, [false]])
  assert.equal(state.paths.filter((p) => p.path.startsWith('/data/ngoai_qua')).length, 1, 'refused before the rows are read')
  versions.unshift({ slug: 'qua', so: 2, tai_boi: 'nv.kho' })
  assert.deepEqual([(await call(url, undefined, 'GET')).statusCode, await list()], [200, [true]])
  // The system administrator registers and replaces files, and still reads no value; another head and the board do not even have it.
  state.user = ADMIN
  assert.deepEqual([(await call(url, undefined, 'GET')).statusCode, await list()], [403, [false]])
  for (const roles of [['tp-mh'], ['ban-giam-doc'], ['quan-tri-quy-trinh']]) {
    state.user = { username: 'ai', roles }
    assert.equal((await call(url, undefined, 'GET')).statusCode, 403, roles[0])
  }
  // The old value of a changed cell is told to the same people only.
  const csv = 'Mã,Tên,Số lượng\nQ1,Bình,1.205\n'
  state.user = { username: 'tp.kho', roles: ['tp-kho'] }
  assert.deepEqual((await call('/api/lien-thong/tep/xem-truoc', { slug: 'qua', csv })).json().doi, [{ dong: 'Q1', cot: 'Số lượng', cu: '1.250', moi: '1.205' }])
  versions.shift()
  state.user = { username: 'nv.kho', roles: ['nhan-vien'] }
  assert.equal((await call('/api/lien-thong/tep/xem-truoc', { slug: 'qua', csv })).json().doi, undefined)
})

// SPDX-License-Identifier: Apache-2.0
// The confirmation tasks of spec 2 against a fake gateway: what each sync hands the database and which instances it starts
// or removes, the proposal behind a task, what completing one requires, and the worker's decision.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createLienThong } from '../lien-thong.ts'
import type { LienThongPhieuDep } from '../lien-thong.ts'
import { qualityOf } from '../quality.ts'
import type { GwOptions } from '../../infra/platform.ts'
import type { ErrorWithDetail, GwFn, LinkRow, RegistryEntry, UnitRow } from '../types.ts'

const ROWS: { units: UnitRow[]; registry: RegistryEntry[]; records: Record<string, Array<Record<string, unknown>>>; links: LinkRow[] } = {
  units: [{ ma_dv: 'kho', ten: 'Kho vận', nhom_truong: 'tp-kho' }, { ma_dv: 'mh', ten: 'Phòng Mua hàng', nhom_truong: null }],
  registry: [
    { view: 'kho_ts', khoa: 'ma', thuc_the: 'Asset', khai_niem: { ten: 'Asset.name', ncc: 'Asset.vendorName' }, nhan: 'Tài sản', phong_ban: 'Kho vận',
      don_vi: 'kho', ca_nhan: false, goc: [] },
    { view: 'mh_ncc', khoa: 'ma', thuc_the: 'Vendor', khai_niem: { ten: 'Vendor.name', mst: 'Vendor.taxCode' }, nhan: 'Nhà cung cấp',
      phong_ban: 'Phòng Mua hàng', don_vi: 'mh', ca_nhan: false, goc: [] },
  ],
  records: { kho_ts: [{ ma: 'TS-3', ten: 'Bản quyền', ncc: 'Phan mem Van Khe' }],
    mh_ncc: [{ ma: 'NCC-1', ten: 'Công ty TNHH Phần mềm Vân Khê (mẫu)', mst: '9900100001' }] },
  links: [],
}

type FakeCall = { svc: string; method: string; path: string; body: unknown }

// answers: { 'METHOD /path-without-query': value | (body, path) => value }.
function fake(answers: Record<string, unknown> = {}, phieu: LienThongPhieuDep | null = null) {
  const calls: FakeCall[] = []
  let n = 0
  const gw: GwFn = async (svc, path, opts: GwOptions = {}) => {
    const method = opts.method ?? 'GET'
    calls.push({ svc, method, path, body: opts.body })
    const answer = answers[`${method} ${path.split('?')[0]}`]
    if (typeof answer === 'function') return (answer as (body: unknown, path: string) => unknown)(opts.body, path)
    if (answer !== undefined) return answer
    if (method === 'POST' && path === '/workflow/runtime/process-instances') return { id: `pi-${++n}` }
    if (method === 'DELETE') return null
    throw new Error(`Unexpected gateway request: ${method} ${path}`)
  }
  const touched: number[] = []
  const warned: Array<string | undefined> = []
  const lt = createLienThong({ gw, bffToken: async () => 'svc', log: { warn: (_o, m) => warned.push(m), error: (_o, m) => warned.push(m), info() {} }, touch: () => touched.push(1), phieu })
  return { lt, calls, touched, warned }
}
// What the worker returns for a decision that makes no ticket: the gateway after it leaves no task.
const NO_ROUTE = [{ name: 'mucApDung', type: 'string', value: '' }, { name: 'nguoiApDung', type: 'string', value: '' }]
const status = (s: number): ErrorWithDetail => Object.assign(new Error('gateway'), { status: s })

test('a sync hands the database the current items, removes what is gone, and starts one task per new item for its unit head', async () => {
  const { lt, calls, warned } = fake({
    'POST /data/rpc/ekg_de_xuat_dong_bo': { start: [{ id: 7, loai: 'gop', don_vi: 'kho', title: 'Xác nhận nhà cung cấp: “Phan mem Van Khe” (Kho vận)' },
      { id: 8, loai: 'xung-dot', don_vi: 'mh', title: 'Dữ liệu lệch' }], close: ['pi-old'] },
    'POST /data/rpc/ekg_de_xuat_gan': true,
  })
  await lt.reconcile('svc', ROWS, '2026-11-06T08:00:00.000Z')
  const { items: sent, readAt } = (calls.find((c) => c.path === '/data/rpc/ekg_de_xuat_dong_bo')!.body as { p: { items: unknown[]; readAt: string } }).p
  assert.equal(readAt, '2026-11-06T08:00:00.000Z', 'when the sync read its data')
  assert.deepEqual(sent, qualityOf(ROWS))
  assert.equal(sent.length, 1, 'the fixture has one match')
  assert.ok(calls.some((c) => c.method === 'DELETE' && c.path === '/workflow/runtime/process-instances/pi-old'))
  const starts = calls.filter((c) => c.method === 'POST' && c.path === '/workflow/runtime/process-instances')
  assert.deepEqual(starts.map((c) => c.body), [{ processDefinitionKey: 'xac-nhan-lien-thong', variables: [
    { name: 'loai', type: 'string', value: 'gop' }, { name: 'deXuatId', type: 'string', value: '7' },
    { name: 'title', type: 'string', value: 'Xác nhận nhà cung cấp: “Phan mem Van Khe” (Kho vận)' }, { name: 'nhomXuLy', type: 'string', value: 'tp-kho' }] }])
  assert.deepEqual(calls.filter((c) => c.path === '/data/rpc/ekg_de_xuat_gan').map((c) => (c.body as { p: unknown }).p), [{ id: 7, pid: 'pi-1' }])
  assert.deepEqual(warned, ['ekg: no head group for a proposal'], 'a unit without a head waits for one')
})

test('a start that lost a race is removed; a failed start waits for the next sync; an instance already gone is no error', async () => {
  let starts = 0
  const { lt, calls, warned } = fake({
    'POST /data/rpc/ekg_de_xuat_dong_bo': { start: [{ id: 1, loai: 'gop', don_vi: 'kho', title: 'a' }, { id: 2, loai: 'gop', don_vi: 'kho', title: 'b' }],
      close: ['pi-gone', 'pi-err'] },
    'DELETE /workflow/runtime/process-instances/pi-gone': () => { throw status(404) },
    'DELETE /workflow/runtime/process-instances/pi-err': () => { throw status(502) },
    'POST /workflow/runtime/process-instances': () => { if (++starts === 1) throw status(502); return { id: `pi-${starts}` } },
    'POST /data/rpc/ekg_de_xuat_gan': false,
  })
  await lt.reconcile('svc', ROWS)
  assert.deepEqual(warned, ['ekg: instance not closed', 'ekg: confirmation task not started'])
  assert.ok(calls.some((c) => c.method === 'DELETE' && c.path === '/workflow/runtime/process-instances/pi-2'), 'the instance that lost the race')
})

const TASK = { id: 't1', processInstanceId: 'pi-9', processDefinitionId: 'xac-nhan-lien-thong:1:5' }
const proposal = (over?: Record<string, unknown>) => ({ id: 7, loai: 'gop', trang_thai: 'mo', don_vi: 'kho', ket_qua: null,
  noi_dung: { title: 'x', candidates: [{ key: 'Vendor:mst:9900100001' }] }, ...over })
const withProposal = (p: Record<string, unknown> | null) => fake({
  'GET /workflow/runtime/process-instances/pi-9/variables': [{ name: 'deXuatId', value: '7' }, { name: 'loai', value: p?.loai ?? 'gop' }],
  'GET /data/ekg_de_xuat': p ? [p] : [],
})

test('the proposal behind a task is read by its id and its instance together', async () => {
  const { lt, calls } = withProposal(proposal())
  assert.equal((await lt.proposalOf('svc', TASK)).id, 7)
  assert.equal(calls.at(-1)!.path, '/data/ekg_de_xuat?id=eq.7&process_instance_id=eq.pi-9&select=id,loai,trang_thai,don_vi,noi_dung,ket_qua')
  await assert.rejects(withProposal(null).lt.proposalOf('svc', TASK), (e: ErrorWithDetail) => e.status === 404)
})

test('completing checks what the form cannot: a reason to return or accept, a vendor among the candidates, an open proposal', async () => {
  const done = (p: Record<string, unknown> | null, values: Record<string, unknown>) => withProposal(p).lt.check('svc', TASK, values)
  const bad = (p: Record<string, unknown> | null, values: Record<string, unknown>, code: number, re: RegExp) => assert.rejects(done(p, values), (e: ErrorWithDetail) => e.status === code && re.test(e.message), re as unknown as string)
  await done(proposal(), { decision: 'dong-y', ungVien: 'Vendor:mst:9900100001' })
  await done(proposal(), { decision: 'khong-phai' })
  await bad(proposal(), { decision: 'dong-y', ungVien: 'Vendor:mst:1' }, 400, /nhà cung cấp trong danh sách gợi ý/)
  await bad(proposal(), { decision: 'dong-y' }, 400, /nhà cung cấp trong danh sách gợi ý/)
  await bad(proposal({ loai: 'nguon' }), { decision: 'tra-lai', yKien: '  ' }, 400, /ý kiến/)
  await done(proposal({ loai: 'nguon' }), { decision: 'duyet' })
  await bad(proposal({ loai: 'xung-dot' }), { decision: 'chap-nhan' }, 400, /lý do/)
  await done(proposal({ loai: 'xung-dot', noi_dung: { title: 'x', master: { view: 'mh_ncc' } } }), { decision: 'da-sua' })
  await bad(proposal(), { decision: 'duyet' }, 400, /không hợp lệ/)
  await bad(proposal({ loai: 'xung-dot' }), { decision: 'dong-y' }, 400, /không hợp lệ/)
  await bad(proposal({ trang_thai: 'da-xu-ly' }), { decision: 'khong-phai' }, 409, /đã được xử lý/)
})

test('the worker applies the decision with who made it, bound to its instance; a retried job wakes nothing', async () => {
  let applied = true
  const { lt, calls, touched } = fake({ 'POST /data/rpc/ekg_quyet_dinh': () => ({ applied }) })
  const job = { id: 'j1', processInstanceId: 'pi-9', processDefinitionId: 'xac-nhan-lien-thong:1:1' }
  assert.deepEqual(await lt.decide(job, { deXuatId: '7', loai: 'gop', decision: 'dong-y', ungVien: 'Vendor:mst:9900100001', lastApprover: 'tp.kho' }), NO_ROUTE)
  assert.deepEqual((calls.at(-1)!.body as { p: unknown }).p, { id: 7, pid: 'pi-9', decision: 'dong-y', by: 'tp.kho', note: '', vendor: 'Vendor:mst:9900100001' })
  applied = false
  await lt.decide(job, { deXuatId: '7', loai: 'xung-dot', decision: 'chap-nhan', lyDo: 'Tài khoản phụ đã đăng ký', lastApprover: 'ketoan' })
  assert.deepEqual((calls.at(-1)!.body as { p: unknown }).p, { id: 7, pid: 'pi-9', decision: 'chap-nhan', by: 'ketoan', note: 'Tài khoản phụ đã đăng ký', vendor: null })
  assert.equal(touched.length, 1, 'only an applied decision wakes the sync')
})

test('a registration replaces a pending one and its task; undoing it removes its tasks and wakes the graph', async () => {
  const { lt, calls, touched } = fake({
    'POST /data/rpc/ekg_nguon_luu': { id: 11, close: 'pi-old' },
    'POST /data/rpc/ekg_de_xuat_gan': true,
    'POST /data/rpc/ekg_nguon_xoa': { removed: true, close: ['pi-1'] },
  })
  const entry = { view: 'kho_tai_san', noi_dung: { title: 'Xác nhận nguồn dữ liệu: Tài sản (Kho vận)' } }
  assert.deepEqual(await lt.register('svc', entry, 'tp-kho'), { id: 11, confirmed: false })
  assert.deepEqual(calls.map((c) => `${c.method} ${c.path}`), ['POST /data/rpc/ekg_nguon_luu', 'DELETE /workflow/runtime/process-instances/pi-old',
    'POST /workflow/runtime/process-instances', 'POST /data/rpc/ekg_de_xuat_gan'])
  assert.deepEqual((calls[0].body as { p: unknown }).p, entry)
  assert.deepEqual((calls[2].body as { variables: Array<{ value: string }> }).variables.map((v) => v.value), ['nguon', '11', 'Xác nhận nguồn dữ liệu: Tài sản (Kho vận)', 'tp-kho'])
  assert.equal(touched.length, 0, 'a pending source is not in the graph')
  assert.equal(await lt.unregister('svc', 'kho_tai_san'), true)
  assert.deepEqual((calls.at(-2)!.body as { p: unknown }).p, { view: 'kho_tai_san' })
  assert.equal(calls.at(-1)!.path, '/workflow/runtime/process-instances/pi-1')
  assert.equal(touched.length, 1)
})

test('a head who registers for their own unit has confirmed it: decided in their name, no task left, the graph wakes', async () => {
  const answers = { 'POST /data/rpc/ekg_nguon_luu': { id: 11 }, 'POST /data/rpc/ekg_de_xuat_gan': true, 'POST /data/rpc/ekg_quyet_dinh': { applied: true } as unknown }
  const own = fake(answers)
  assert.deepEqual(await own.lt.register('svc', { view: 'ngoai_qua' }, 'tp-kho', 'tp.kho'), { id: 11, confirmed: true })
  assert.deepEqual(own.calls.slice(-2).map((c) => `${c.method} ${c.path}`), ['POST /data/rpc/ekg_quyet_dinh', 'DELETE /workflow/runtime/process-instances/pi-1'])
  assert.deepEqual((own.calls.at(-2)!.body as { p: unknown }).p, { id: 11, pid: 'pi-1', decision: 'duyet', by: 'tp.kho', note: '', vendor: null })
  assert.equal(own.touched.length, 1)
  const failed = fake({ ...answers, 'POST /data/rpc/ekg_quyet_dinh': () => { throw status(503) } })
  assert.deepEqual(await failed.lt.register('svc', { view: 'ngoai_qua' }, 'tp-kho', 'tp.kho'), { id: 11, confirmed: false })
  assert.equal(failed.calls.at(-1)!.path, '/data/rpc/ekg_quyet_dinh', 'the task stays for the head to confirm')
})

test('the worker refuses a job that is not from a system process, before any call', async () => {
  const { lt, calls } = fake()
  await assert.rejects(lt.decide({ id: 'j2', processInstanceId: 'pi-9', processDefinitionId: 'chi-tieu:1:5' }, { deXuatId: '7', decision: 'dong-y' }), /not from a system process/)
  assert.equal(calls.length, 0)
})

test('completing a task whose proposal is closed or gone removes that dead task; an open one keeps it', async () => {
  const deletes = (calls: FakeCall[]) => calls.filter((c) => c.method === 'DELETE').map((c) => c.path)
  const closed = withProposal(proposal({ trang_thai: 'tu-dong-dong' }))
  await assert.rejects(closed.lt.check('svc', TASK, { decision: 'khong-phai' }), (e: ErrorWithDetail) => e.status === 409)
  assert.deepEqual(deletes(closed.calls), ['/workflow/runtime/process-instances/pi-9'])
  const gone = withProposal(null)
  await assert.rejects(gone.lt.check('svc', TASK, { decision: 'khong-phai' }), (e: ErrorWithDetail) => e.status === 404)
  assert.deepEqual(deletes(gone.calls), ['/workflow/runtime/process-instances/pi-9'])
  const unreachable = fake({
    'GET /workflow/runtime/process-instances/pi-9/variables': [{ name: 'deXuatId', value: '7' }],
    'GET /data/ekg_de_xuat': () => { throw Object.assign(new Error('gateway'), { status: 404, detail: 'GET /data/ekg_de_xuat -> 404 {"code":"PGRST205"}' }) },
  })
  await assert.rejects(unreachable.lt.check('svc', TASK, { decision: 'khong-phai' }), (e: ErrorWithDetail) => e.status === 404 && Boolean(e.detail))
  assert.deepEqual(deletes(unreachable.calls), [], 'a gateway 404 is no proof the task is dead')
  const open = withProposal(proposal())
  await open.lt.check('svc', TASK, { decision: 'khong-phai' })
  await assert.rejects(open.lt.check('svc', TASK, { decision: 'duyet' }), (e: ErrorWithDetail) => e.status === 400)
  assert.deepEqual(deletes(open.calls), [])
})

test('the worker ends a job the database refuses on purpose (42501, 22023); any other failure is thrown for a retry', async () => {
  const job = { id: 'j3', processInstanceId: 'pi-9', processDefinitionId: 'xac-nhan-lien-thong:1:1' }
  const refused = (detail: string) => fake({ 'POST /data/rpc/ekg_quyet_dinh': () => { throw Object.assign(new Error('Nền tảng từ chối yêu cầu'), { status: 502, detail }) } })
  for (const code of ['400 {"code":"22023"}', '403 {"code":"42501"}']) {
    const { lt, warned } = refused(`POST /data/rpc/ekg_quyet_dinh -> ${code}`)
    assert.deepEqual(await lt.decide(job, { deXuatId: '7', decision: 'x' }), NO_ROUTE)
    assert.deepEqual(warned, ['ekg: decision refused'])
  }
  for (const other of ['401 Unauthorized', '404 {"code":"PGRST202","message":"Could not find the function"}']) {
    await assert.rejects(refused(`POST /data/rpc/ekg_quyet_dinh -> ${other}`).lt.decide(job, { deXuatId: '7', decision: 'dong-y' }), (e: ErrorWithDetail) => e.status === 502)
  }
  await assert.rejects(refused('POST /data/rpc/ekg_quyet_dinh -> 503 unavailable').lt.decide(job, { deXuatId: '7', decision: 'dong-y' }), (e: ErrorWithDetail) => e.status === 502)
  const down = fake({ 'POST /data/rpc/ekg_quyet_dinh': () => { throw new TypeError('fetch failed') } })
  await assert.rejects(down.lt.decide(job, { deXuatId: '7', decision: 'dong-y' }), /fetch failed/)
})

test('a conflict decision hands the ticket service the decision; its route picks the applying step', async () => {
  const seen: unknown[] = []
  const phieu: LienThongPhieuDep = { fromConflict: async (_svc, x) => { seen.push(x); return { muc: 'tep', nguoi: 'nv.kt', nhom: 'tp-ktoan' } }, decide: async () => null }
  const calls: string[] = []
  const gw: GwFn = async (_svc, path, opts = {}) => { calls.push(path); if (path === '/data/rpc/ekg_quyet_dinh') return { applied: true }; throw new Error(path) }
  const lt = createLienThong({ gw, bffToken: async () => 'svc', log: { warn() {}, error() {}, info() {} }, phieu })
  const job = { id: 'j1', processInstanceId: 'pi-9', processDefinitionId: 'xac-nhan-lien-thong:2:1' }
  assert.deepEqual(await lt.decide(job, { deXuatId: '7', loai: 'xung-dot', decision: 'da-sua', lastApprover: 'tp.ktoan', giaTriDung: '' }),
    [{ name: 'mucApDung', type: 'string', value: 'tep' }, { name: 'nguoiApDung', type: 'string', value: 'nv.kt' }])
  assert.deepEqual(seen, [{ deXuatId: 7, pid: 'pi-9', decision: 'da-sua', by: 'tp.ktoan', note: '', giaTri: null }])
})

test('a ticket confirmation goes to the ticket service, never to ekg_quyet_dinh', async () => {
  const phieu: LienThongPhieuDep = { fromConflict: async () => null, decide: async (_svc, x) => (x.decision === 'ap-dung' ? { muc: 'tu-doc', nguoi: '', nhom: 'tp-mh' } : null) }
  const gw: GwFn = async (_svc, path) => { throw new Error(`Unexpected gateway request: ${path}`) }
  const lt = createLienThong({ gw, bffToken: async () => 'svc', log: { warn() {}, error() {}, info() {} }, phieu })
  const job = { id: 'j2', processInstanceId: 'pi-3', processDefinitionId: 'xac-nhan-lien-thong:2:1' }
  assert.deepEqual(await lt.decide(job, { loai: 'phieu', phieuId: '5', decision: 'ap-dung', lastApprover: 'tp.mh' }),
    [{ name: 'mucApDung', type: 'string', value: 'tu-doc' }, { name: 'nguoiApDung', type: 'string', value: '' }])
})

test('a ticket step is checked against its ticket: open in the right state, a listed decision, a reason to refuse', async () => {
  const ticket = { id: 5, view: 'mh_ncc', nguon_nhan: 'Nhà cung cấp', phong_ban: 'Phòng Mua hàng', don_vi: 'mh', thao_tac: 'sua', khoa_cot: 'ma_ncc',
    khoa_gia_tri: 'NCC-4', truong: [], ly_do: {}, ho_so: null, trang_thai: 'cho-xac-nhan', tao_luc: '2026-11-10T01:00:00Z' }
  const { lt } = fake({ 'GET /data/phieu_du_lieu': [ticket] })
  const task = { id: 't1', name: 'Xác nhận thay đổi dữ liệu', taskDefinitionKey: 'confirmTicket', processInstanceId: 'pi-3' }
  assert.equal((await lt.proposalOf('svc', task)).noi_dung.phieu!.ma, 'PT-000005')
  await assert.rejects(lt.check('svc', task, { decision: 'da-sua' }), (e: ErrorWithDetail) => e.status === 400)
  await assert.rejects(lt.check('svc', task, { decision: 'tu-choi', lyDo: ' ' }), /lý do/)
  await lt.check('svc', task, { decision: 'ap-dung' })
  await assert.rejects(lt.check('svc', { ...task, taskDefinitionKey: 'applyOwn' }, { decision: 'da-sua' }), (e: ErrorWithDetail) => e.status === 409)
})

test('without a master, fixing needs one of the values in conflict', async () => {
  const { lt } = fake({ 'GET /workflow/runtime/process-instances/pi-1/variables': [{ name: 'deXuatId', value: '9' }],
    'GET /data/ekg_de_xuat': [{ id: 9, loai: 'xung-dot', trang_thai: 'mo', don_vi: 'quan-tri-he-thong', noi_dung: { master: null, values: ['1', '2'] } }] })
  const task = { id: 't1', taskDefinitionKey: 'resolveConflict', processInstanceId: 'pi-1' }
  await assert.rejects(lt.check('svc', task, { decision: 'da-sua', giaTriDung: '3' }), /giá trị đúng/)
  await lt.check('svc', task, { decision: 'da-sua', giaTriDung: '2' })
})

test('a conflict no master settles is a task for the system administrator', async () => {
  const { lt, calls } = fake({ 'POST /data/rpc/ekg_de_xuat_dong_bo': { start: [{ id: 9, loai: 'xung-dot', don_vi: 'quan-tri-he-thong', title: 'Dữ liệu lệch' }], close: [] },
    'POST /data/rpc/ekg_de_xuat_gan': true })
  await lt.reconcile('svc', ROWS, '2026-11-06T08:00:00.000Z')
  const start = calls.find((c) => c.method === 'POST' && c.path === '/workflow/runtime/process-instances')!
  assert.equal((start.body as { variables: Array<{ name: string; value: string }> }).variables.find((v) => v.name === 'nhomXuLy')!.value, 'quan-tri-he-thong')
})

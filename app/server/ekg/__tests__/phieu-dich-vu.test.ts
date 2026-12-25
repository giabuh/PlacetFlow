// SPDX-License-Identifier: Apache-2.0
// The ticket service against a fake gateway that keeps tickets in memory and moves them as api.phieu_chuyen does: a write block's
// ticket (asked, applied at once, or skipped), the head's answer, a conflict decision, the check after a sync, the owner's switch.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPhieu } from '../phieu.ts'
import { noRules } from '../../../test/support/shown.ts'
import { CASE, LABEL, OPEN_DEF, RULED_DEF, shownOf } from '../../../test/support/read-rules.ts'
import type { GwOptions } from '../../infra/platform.ts'
import type { ErrorWithDetail, GwFn } from '../types.ts'

const MOVES = new Set(['cho-xac-nhan>dang-ap-dung', 'cho-xac-nhan>tu-choi', 'dang-ap-dung>da-gui', 'dang-ap-dung>da-khop', 'dang-ap-dung>tu-choi',
  'dang-ap-dung>gui-loi', 'da-gui>da-khop', 'gui-loi>da-khop'])
const NCC = { nhan: 'Nhà cung cấp', phong_ban: 'Phòng Mua hàng', cot: { ma_so_thue: { nhan: 'Mã số thuế' }, ten_nha_cung_cap: { nhan: 'Tên nhà cung cấp' } } }
const UNITS = [{ ma_dv: 'mh', nhom_truong: 'tp-mh' }, { ma_dv: 'ktoan', nhom_truong: 'tp-ktoan' }]

type DbOver = {
  rows?: Record<string, Array<Record<string, unknown>>>
  files?: Array<Record<string, unknown>>
  dich?: Array<Record<string, unknown>>
  reg?: Array<Record<string, unknown>>
  versions?: Array<Record<string, unknown>>
  deXuat?: Array<Record<string, unknown>>
}

type TicketRec = Record<string, unknown> & {
  id: number
  view: string
  trang_thai: string
  khoa_van_tay?: string
  khoa_gia_tri?: string
  don_vi?: string
  process_instance_id?: string | null
  muc?: string | null
  gui_than?: string
  truong?: Array<{ moi?: unknown }>
}

function db(over: DbOver = {}, shown = noRules) {
  const s: {
    tickets: TicketRec[]
    moves: Array<Record<string, unknown>>
    starts: Array<Record<string, unknown>>
    deleted: Array<string | undefined>
    patches: Array<Record<string, unknown>>
    upserts: Array<Record<string, unknown>>
    rows: Record<string, Array<Record<string, unknown>>>
    n: number
    pi: number
    files: Array<Record<string, unknown>>
    dich: Array<Record<string, unknown>>
    reg: Array<Record<string, unknown>>
    versions: Array<Record<string, unknown>>
    deXuat: Array<Record<string, unknown>>
    history?: Array<Record<string, unknown>>
  } = { tickets: [], moves: [], starts: [], deleted: [], patches: [], upserts: [], rows: over.rows ?? {}, n: 0, pi: 0,
    files: over.files ?? [], dich: over.dich ?? [], reg: over.reg ?? [{ view: 'ngoai_nha_cung_cap', don_vi: 'mh', khai_niem: {} }],
    versions: over.versions ?? [], deXuat: over.deXuat ?? [] }
  const q = (path: string, name: string): string => decodeURIComponent(new RegExp(`[?&]${name}=eq\\.([^&]*)`).exec(path)?.[1] ?? '')
  const gw: GwFn = async (_svc, path, opts: GwOptions = {}) => {
    const m = opts.method ?? 'GET'
    if (path === '/data/rpc/phieu_tao') {
      const p = (opts.body as { p: Record<string, unknown> }).p
      const old = s.tickets.find((t) => t.khoa_van_tay === p.khoa_van_tay)
      if (old) return { ...old, moi: false }
      const { luc, ...cols } = p
      const t = { id: ++s.n, trang_thai: 'cho-xac-nhan', tao_boi: 'he-thong', tao_luc: '2026-11-10T01:00:00Z', process_instance_id: null, muc: null, ...cols } as unknown as TicketRec
      s.tickets.push(t)
      return { ...t, moi: true }
    }
    if (path === '/data/rpc/phieu_chuyen') {
      const p = (opts.body as { p: Record<string, unknown> }).p
      const t = s.tickets.find((x) => x.id === Number(p.id))
      if (!t || !MOVES.has(`${t.trang_thai}>${p.den}`)) return null
      s.moves.push({ id: t.id, den: p.den, boi: p.boi, ghi_chu: p.ghi_chu, khop_ban: p.khop_ban })
      Object.assign(t, { trang_thai: p.den, ...(p.muc as string && { muc: p.muc }), ...(p.gui_than as string && { gui_than: p.gui_than }) })
      return { ...t }
    }
    if (path.startsWith('/data/phieu_du_lieu?id=eq.') && m === 'PATCH') {
      const t = s.tickets.find((x) => x.id === Number(q(path, 'id')))!
      if (path.includes('process_instance_id=is.null') && t.process_instance_id) return []
      Object.assign(t, opts.body)
      s.patches.push({ id: t.id, ...opts.body as Record<string, unknown> })
      return [t]
    }
    if (path.startsWith('/data/phieu_du_lieu?id=eq.')) return s.tickets.filter((t) => t.id === Number(q(path, 'id')))
    if (path.startsWith('/data/phieu_du_lieu?trang_thai=in.')) {
      const states = /trang_thai=in\.\(([^)]*)\)/.exec(path)![1].split(',')
      return s.tickets.filter((t) => states.includes(t.trang_thai))
    }
    if (path.startsWith('/data/nguon_du_lieu?view=eq.')) return q(path, 'view') === 'ngoai_nha_cung_cap' ? [NCC] : []
    if (path.startsWith('/data/nguon_du_lieu?select=')) return [{ view: 'ngoai_nha_cung_cap', cot: NCC.cot }]
    if (path.startsWith('/data/nguon_ngoai?slug=eq.')) return s.files.filter((f) => f.slug === q(path, 'slug'))
    if (path.startsWith('/data/nguon_ngoai?select=')) return s.files
    if (path.startsWith('/data/nguon_ngoai?kieu=eq.tep&')) return s.files.filter((f) => f.kieu === 'tep')
    if (path.startsWith('/data/nguon_ghi?select=')) return s.dich
    if (path.startsWith('/data/ekg_nguon?trang_thai=eq.hoat-dong&')) return s.reg
    if (path.startsWith('/data/phieu_du_lieu?select=*&order=id.desc')) return [...s.tickets].reverse()
    if (path.startsWith('/data/phieu_du_lieu_nhat_ky?phieu_id=in.')) return s.history ?? []
    if (path.startsWith('/data/nguon_ngoai_ban?')) return s.versions
    if (path.startsWith('/data/nguon_ghi?view=eq.')) return s.dich.filter((d) => d.view === q(path, 'view'))
    if (path.startsWith('/data/nguon_ghi?on_conflict=view')) { s.upserts.push(opts.body as Record<string, unknown>); return null }
    if (path.startsWith('/data/ns_don_vi?')) return UNITS
    if (path.startsWith('/data/ekg_nguon?view=eq.')) return s.reg.filter((r) => r.view === q(path, 'view'))
    if (path.startsWith('/data/ekg_nguon?view=in.')) return s.reg
    if (path.startsWith('/data/ekg_de_xuat?id=eq.')) return s.deXuat.filter((d) => d.id === Number(q(path, 'id')))
    if (path === '/workflow/runtime/process-instances' && m === 'POST') { s.starts.push(Object.fromEntries((opts.body as { variables: Array<{ name: string; value: unknown }> }).variables.map((v) => [v.name, v.value]))); return { id: `pi-${++s.pi}` } }
    if (path.startsWith('/workflow/runtime/process-instances/') && m === 'DELETE') { s.deleted.push(path.split('/').pop()); return null }
    const view = /^\/data\/([a-z_]+)\?/.exec(path)?.[1]
    if (view && s.rows[view]) return s.rows[view].filter((r) => path.includes(`=eq.${encodeURIComponent(Object.values(r)[0] as string)}`))
    throw new Error(`Unexpected gateway request: ${m} ${path}`)
  }
  const warned: Array<string | undefined> = []
  const phieu = createPhieu({ gw, bffToken: async () => 'svc', shown, log: { warn: (_o, msg) => warned.push(msg), error: (_o, msg) => warned.push(msg) },
    now: () => Date.parse('2026-11-10T03:00:00Z'), publicUrl: 'https://placetflow.example', orgName: async () => 'CÔNG TY MẪU', env: {} })
  return { s, phieu, warned }
}

const CFG = JSON.stringify({ view: 'ngoai_nha_cung_cap', op: 'them', key: { column: 'ma_so_thue', from: 'maSoThue' }, fields: [{ column: 'ten_nha_cung_cap', from: 'title' }] })
const JOB = { id: 'j1', processInstanceId: 'pi-req', processDefinitionId: 'dang-ky-nha-cung-cap:1:7', elementId: 'write1' }
const VARS = { ghi_write1: CFG, title: 'Công ty An Phát', maSoThue: '0310000003', initiator: 'nv.mh', lastApprover: 'tp.mh' }

test('an approved request makes one ticket waiting for the owner, with a confirmation task for the head; a retried job makes nothing more', async () => {
  const { s, phieu } = db()
  assert.deepEqual(await phieu.fromRequest(JOB, VARS), [])
  assert.equal(s.tickets.length, 1)
  assert.deepEqual([s.tickets[0].trang_thai, s.tickets[0].khoa_gia_tri, s.tickets[0].don_vi, s.tickets[0].process_instance_id], ['cho-xac-nhan', '0310000003', 'mh', 'pi-1'])
  assert.deepEqual(s.starts, [{ loai: 'phieu', phieuId: '1', title: 'Thay đổi dữ liệu Nhà cung cấp (Phòng Mua hàng): thêm 0310000003',
    nhomXuLy: 'tp-mh', mucApDung: '', nguoiApDung: '' }])
  await phieu.fromRequest(JOB, VARS)
  assert.equal(s.tickets.length, 1)
  assert.equal(s.starts.length, 1)
})

test('with "áp ngay" a file source gets a task for the person in charge, and a mức 3 source is queued with its signed body', async () => {
  const file = db({ files: [{ slug: 'nha_cung_cap', kieu: 'tep', don_vi: 'mh', phu_trach: 'nv.mh' }], dich: [{ view: 'ngoai_nha_cung_cap', ap_ngay: true, dia_chi: null }] })
  await file.phieu.fromRequest(JOB, VARS)
  assert.deepEqual([file.s.tickets[0].trang_thai, file.s.tickets[0].muc], ['dang-ap-dung', 'tep'])
  assert.deepEqual(file.s.starts.map((v) => [v.loai, v.mucApDung, v.nguoiApDung, v.nhomXuLy]), [['ap-dung', 'tep', 'nv.mh', 'tp-mh']])
  const ghi = db({ dich: [{ view: 'ngoai_nha_cung_cap', ap_ngay: true, dia_chi: 'https://mh.example/nhan' }] })
  await ghi.phieu.fromRequest(JOB, VARS)
  const t = ghi.s.tickets[0]
  assert.deepEqual([t.trang_thai, t.muc, JSON.parse(t.gui_than!).id], ['dang-ap-dung', 'ghi', 'PT-000001'])
  assert.equal(ghi.s.starts.length, 0, 'mức 3 needs no task: the sender takes it')
})

test('a ticket names its request by the title only when every step of that version may read it; the columns it writes are its purpose', async () => {
  const cfg = JSON.stringify({ ...JSON.parse(CFG), fields: [{ column: 'ten_nha_cung_cap', from: 'ten' }] })
  const ticket = async (definition: string) => {
    const to = db({ dich: [{ view: 'ngoai_nha_cung_cap', ap_ngay: true, dia_chi: 'https://mh.example/nhan' }] }, shownOf())
    await to.phieu.fromRequest({ ...JOB, processInstanceId: CASE, processDefinitionId: definition }, { ...VARS, ghi_write1: cfg, ten: 'An Phát', title: 'SECRET-title' })
    return to.s.tickets[0]
  }
  const ruled = await ticket(RULED_DEF)
  assert.doesNotMatch(JSON.stringify(ruled), /SECRET/, 'neither the page nor the body sent out')
  assert.equal((ruled.ly_do as { tieuDe: string }).tieuDe, LABEL)
  assert.equal(JSON.parse(ruled.gui_than!).data.lyDo.tieuDe, LABEL)
  assert.equal(ruled.truong![0].moi, 'An Phát')
  assert.equal(((await ticket(OPEN_DEF)).ly_do as { tieuDe: string }).tieuDe, 'SECRET-title')
})

test('an empty key makes no ticket and the request goes on; a system process never reaches the write worker', async () => {
  const { s, phieu, warned } = db()
  assert.deepEqual(await phieu.fromRequest(JOB, { ...VARS, maSoThue: ' ' }), [])
  assert.equal(s.tickets.length, 0)
  assert.deepEqual(warned, ['phieu: the key field is empty, no ticket'])
  await assert.rejects(phieu.fromRequest({ ...JOB, processDefinitionId: 'xac-nhan-lien-thong:1:1' }, VARS), /system process/)
})

test('the head agrees: the ticket is applied the way its source takes data; refuses: it is closed with the reason; another instance changes nothing', async () => {
  const { s, phieu } = db()
  await phieu.fromRequest(JOB, VARS)
  assert.equal(await phieu.decide('svc', { id: 1, pid: 'pi-other', decision: 'ap-dung', by: 'tp.mh', note: '' }), null)
  assert.equal(s.moves.length, 0)
  const route = await phieu.decide('svc', { id: 1, pid: 'pi-1', decision: 'ap-dung', by: 'tp.mh', note: '' })
  assert.deepEqual([route!.muc, route!.nhom, s.tickets[0].trang_thai, s.moves[0].boi], ['tu-doc', 'tp-mh', 'dang-ap-dung', 'tp.mh'])
  const other = db()
  await other.phieu.fromRequest(JOB, VARS)
  assert.equal(await other.phieu.decide('svc', { id: 1, pid: 'pi-1', decision: 'tu-choi', by: 'tp.mh', note: 'Đã có nhà cung cấp này' }), null)
  assert.deepEqual([other.s.tickets[0].trang_thai, other.s.moves[0].ghi_chu], ['tu-choi', 'Đã có nhà cung cấp này'])
})

const LECH = (master: boolean) => ({ id: 9, loai: 'xung-dot', tao_luc: '2026-11-01T02:00:00Z', noi_dung: { title: 'Dữ liệu lệch: Số tài khoản', concept: 'bankAccount',
  conceptLabel: 'Số tài khoản', values: ['190355550004', '190355550040'],
  members: [{ view: 'kt_dt', department: 'Phòng Kế toán', unit: 'ktoan', id: 'DT-4', value: '190355550040', master: false },
    { view: 'mh_ncc', department: 'Phòng Mua hàng', unit: 'mh', id: 'NCC-4', value: '190355550004', master: Boolean(master) }],
  master: master ? { view: 'mh_ncc', department: 'Phòng Mua hàng', unit: 'mh' } : null,
  deviating: master ? { view: 'kt_dt', department: 'Phòng Kế toán', unit: 'ktoan' } : null } })
const REG = [{ view: 'kt_dt', khoa: 'ma', khai_niem: { stk: 'Vendor.bankAccount' }, nhan: 'Đối tượng', phong_ban: 'Phòng Kế toán', don_vi: 'ktoan' },
  { view: 'mh_ncc', khoa: 'ma_ncc', khai_niem: { stk: 'Vendor.bankAccount' }, nhan: 'Nhà cung cấp', phong_ban: 'Phòng Mua hàng', don_vi: 'mh' }]

test('"Sửa theo phòng gốc" makes the deviating source\'s ticket, carried on by the same task; "Phòng tôi đúng" closes it with the reason', async () => {
  const { s, phieu } = db({ deXuat: [LECH(true)], reg: REG })
  const route = await phieu.fromConflict('svc', { deXuatId: 9, pid: 'pi-9', decision: 'da-sua', by: 'tp.ktoan', note: '', giaTri: null })
  const t = s.tickets[0]
  assert.deepEqual([t.view, t.trang_thai, t.process_instance_id, t.truong![0].moi, route!.muc, route!.nhom], ['kt_dt', 'dang-ap-dung', 'pi-9', '190355550004', 'tu-doc', 'tp-ktoan'])
  assert.equal(s.starts.length, 0, 'the conflict\'s own instance goes on to the applying step')
  const no = db({ deXuat: [LECH(true)], reg: REG })
  assert.equal(await no.phieu.fromConflict('svc', { deXuatId: 9, pid: 'pi-9', decision: 'chap-nhan', by: 'tp.ktoan', note: 'Tài khoản phụ', giaTri: null }), null)
  assert.deepEqual([no.s.tickets[0].trang_thai, no.s.moves[0].ghi_chu], ['tu-choi', 'Tài khoản phụ'])
})

test('without a master the administrator\'s chosen value makes a ticket per other record, each confirmed by its own head', async () => {
  const { s, phieu } = db({ deXuat: [LECH(false)], reg: REG })
  assert.equal(await phieu.fromConflict('svc', { deXuatId: 9, pid: 'pi-9', decision: 'da-sua', by: 'qt.hethong', note: '', giaTri: '190355550004' }), null)
  assert.deepEqual(s.tickets.map((t) => [t.view, t.trang_thai]), [['kt_dt', 'cho-xac-nhan']])
  assert.deepEqual(s.starts.map((v) => [v.loai, v.nhomXuLy]), [['phieu', 'tp-ktoan']])
  const none = db({ deXuat: [LECH(false)], reg: REG })
  await none.phieu.fromConflict('svc', { deXuatId: 9, pid: 'pi-9', decision: 'chap-nhan', by: 'qt.hethong', note: 'x', giaTri: null })
  assert.equal(none.s.tickets.length, 0)
})

test('after a sync a ticket whose source holds the new values is matched with the version read, and its task removed', async () => {
  const { s, phieu } = db({ files: [{ slug: 'nha_cung_cap', kieu: 'tep', don_vi: 'mh', phu_trach: 'nv.mh', doc_luc: '2026-11-10T02:00:00Z' }],
    versions: [{ slug: 'nha_cung_cap', so: 3 }], dich: [{ view: 'ngoai_nha_cung_cap', ap_ngay: true, dia_chi: null }], rows: { ngoai_nha_cung_cap: [] } })
  await phieu.fromRequest(JOB, VARS)
  assert.equal(await phieu.verify('svc'), 0, 'the file has no such row yet')
  s.rows.ngoai_nha_cung_cap = [{ ma_so_thue: '0310000003', ten_nha_cung_cap: 'Công ty An Phát' }]
  assert.equal(await phieu.verify('svc'), 1)
  assert.deepEqual([s.tickets[0].trang_thai, s.moves.at(-1)!.khop_ban], ['da-khop', 'bản 3'])
  assert.deepEqual(s.deleted, ['pi-1'])
})

test('a link source is matched with the time of its read, as a person reads it in Vietnam', async () => {
  const { s, phieu } = db({ files: [{ slug: 'nha_cung_cap', kieu: 'link', doc_luc: '2026-11-10T02:05:09.712+00:00' }],
    dich: [{ view: 'ngoai_nha_cung_cap', ap_ngay: true, dia_chi: null }], rows: { ngoai_nha_cung_cap: [] } })
  await phieu.fromRequest(JOB, VARS)
  s.rows.ngoai_nha_cung_cap = [{ ma_so_thue: '0310000003', ten_nha_cung_cap: 'Công ty An Phát' }]
  assert.equal(await phieu.verify('svc'), 1)
  assert.equal(s.moves.at(-1)!.khop_ban, 'đọc lúc 10/11/2026 09:05')
})

test('the owner\'s head switches "áp ngay"; only the administrator sets the receive address, HTTPS with a secret, never on a file source', async () => {
  const { s, phieu } = db({ reg: [{ view: 'ngoai_nha_cung_cap', don_vi: 'mh', khai_niem: {} }] })
  const head = { username: 'tp.mh', roles: ['tp-mh'] }
  assert.deepEqual(await phieu.setApNgay('ngoai_nha_cung_cap', true, head, UNITS), { view: 'ngoai_nha_cung_cap', apNgay: true })
  assert.deepEqual(s.upserts[0], { view: 'ngoai_nha_cung_cap', ap_ngay: true, sua_boi: 'tp.mh', sua_luc: '2026-11-10T03:00:00.000Z' })
  await assert.rejects(phieu.setApNgay('ngoai_nha_cung_cap', true, { username: 'tp.ktoan', roles: ['tp-ktoan'] }, UNITS), (e: ErrorWithDetail) => e.status === 403)
  const admin = { username: 'qt.hethong', roles: ['quan-tri-he-thong'] }
  assert.deepEqual(await phieu.setDich('ngoai_nha_cung_cap', { diaChi: 'https://mh.example/nhan', khoaBiMat: 'khoa-bi-mat-16-ky-tu' }, admin),
    { view: 'ngoai_nha_cung_cap', coDiaChi: true })
  assert.equal(s.upserts[1].khoa_bi_mat, 'khoa-bi-mat-16-ky-tu')
  await assert.rejects(phieu.setDich('ngoai_nha_cung_cap', { diaChi: 'http://mh.example/nhan', khoaBiMat: 'khoa-bi-mat-16-ky-tu' }, admin), /HTTPS/)
  await assert.rejects(phieu.setDich('ngoai_nha_cung_cap', { diaChi: 'https://mh.example/nhan', khoaBiMat: 'ngan' }, admin), /16/)
  assert.deepEqual(await phieu.setDich('ngoai_nha_cung_cap', { diaChi: '' }, admin), { view: 'ngoai_nha_cung_cap', coDiaChi: false })
  s.files.push({ slug: 'nha_cung_cap', kieu: 'tep' })
  await assert.rejects(phieu.setDich('ngoai_nha_cung_cap', { diaChi: 'https://x.example', khoaBiMat: 'khoa-bi-mat-16-ky-tu' }, admin), /tải tệp/)
})

test('the list shows a head only the sources of their unit, the board every one, how each takes changes, never the address or secret', async () => {
  const { s, phieu } = db({
    reg: [{ view: 'kt_dt', nhan: 'Đối tượng', phong_ban: 'Phòng Kế toán', don_vi: 'ktoan' }, { view: 'ngoai_nha_cung_cap', nhan: 'Nhà cung cấp', phong_ban: 'Phòng Mua hàng', don_vi: 'mh' }],
    files: [{ slug: 'nha_cung_cap', kieu: 'tep' }],
    dich: [{ view: 'kt_dt', ap_ngay: true, dia_chi: 'https://kt.example/nhan', khoa_bi_mat: 'khoa-bi-mat-16-ky-tu' }],
  })
  s.tickets.push({ id: 7, view: 'ngoai_nha_cung_cap', nguon_nhan: 'Nhà cung cấp', phong_ban: 'Phòng Mua hàng', don_vi: 'mh', thao_tac: 'them', khoa_cot: 'ma_so_thue',
    khoa_gia_tri: '0310000003', truong: [], ly_do: { loai: 'ho-so' }, ho_so: 'pi-req', trang_thai: 'dang-ap-dung', muc: 'tep', tao_luc: '2026-11-01T01:00:00Z' },
  { id: 8, view: 'mh_cu', nguon_nhan: 'Danh mục cũ', phong_ban: 'Phòng Mua hàng', don_vi: 'mh', thao_tac: 'sua', khoa_cot: 'ma', khoa_gia_tri: 'A',
    truong: [], ly_do: { loai: 'xung-dot' }, ho_so: null, trang_thai: 'da-khop', muc: 'tu-doc', tao_luc: '2026-11-09T01:00:00Z' })
  s.history = [{ phieu_id: 7, trang_thai: 'cho-xac-nhan', boi: 'he-thong', luc: '2026-11-01T01:00:00Z', ghi_chu: null }]
  const head = await phieu.list({ leader: false, heads: ['mh'], admin: false })
  assert.deepEqual(head.map((n) => [n.view, n.muc, n.laChu, n.phieu.map((p) => p.ma)]), [['ngoai_nha_cung_cap', 'tep', true, ['PT-000007']], ['mh_cu', 'tu-doc', true, ['PT-000008']]],
    'a source no longer registered still shows the tickets it had')
  assert.equal(head[0].phieu[0].quaHan, true)
  assert.deepEqual(head[0].phieu[0].khoa, { cot: 'ma_so_thue', nhan: 'Mã số thuế', giaTri: '0310000003' })
  assert.deepEqual(head[1].phieu[0].khoa, { cot: 'ma', nhan: 'ma', giaTri: 'A' })
  assert.deepEqual(head[0].phieu[0].nhatKy, [{ trangThai: 'cho-xac-nhan', boi: 'he-thong', luc: '2026-11-01T01:00:00Z', ghiChu: null }])
  const board = await phieu.list({ leader: true, heads: [], admin: false })
  assert.deepEqual(board.find((n) => n.view === 'kt_dt'), { view: 'kt_dt', nhan: 'Đối tượng', phongBan: 'Phòng Kế toán', donVi: 'ktoan', muc: 'ghi', apNgay: true,
    coDiaChi: true, laChu: false, xemDuoc: false, phieu: [] })
  assert.doesNotMatch(JSON.stringify(board), /kt\.example|khoa-bi-mat/)
})

test('a head also sees the ticket of another unit that follows their master data, without the owner switch', async () => {
  const { s, phieu } = db({ reg: [{ view: 'kt_dt', nhan: 'Đối tượng', phong_ban: 'Phòng Kế toán', don_vi: 'ktoan' }] })
  const ticket = (id: number, goc: { donVi: string; phongBan: string } | null): TicketRec => ({ id, view: 'kt_dt', nguon_nhan: 'Đối tượng', phong_ban: 'Phòng Kế toán', don_vi: 'ktoan', thao_tac: 'sua', khoa_cot: 'ma_dt',
    khoa_gia_tri: 'DT-004', truong: [], ly_do: { loai: 'xung-dot', goc }, ho_so: null, trang_thai: 'tu-choi', muc: 'tu-doc', tao_luc: '2026-11-09T01:00:00Z' })
  s.tickets.push(ticket(3, { donVi: 'mh', phongBan: 'Phòng Mua hàng' }), ticket(4, null))
  const mh = await phieu.list({ leader: false, heads: ['mh'], admin: false })
  assert.deepEqual(mh.map((n) => [n.view, n.laChu, n.phieu.map((p) => p.ma)]), [['kt_dt', false, ['PT-000003']]])
  assert.deepEqual(await phieu.list({ leader: false, heads: ['ns'], admin: false }), [])
})

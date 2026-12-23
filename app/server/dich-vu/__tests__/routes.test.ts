// SPDX-License-Identifier: Apache-2.0
import { test, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { HttpError } from '../../errors.ts'
import { dungDichVu, viec, bpmn, DV } from '../../../test/support/dich-vu.ts'

process.env.DINH_DANH_SECRET = 'khoa-thu'
const RAW = '079075001234', TEN = 'Nguyễn Văn An'
const dv = structuredClone(DV)         // each test may change the opening hours or the cap of its own service
const h = await dungDichVu({ dichVu: [dv] })
const h2 = await dungDichVu({ bpmnXml: bpmn(['quay1', 'Tiếp nhận'], ['quay2', 'Khám']) })
after(async () => { await h.app.close(); await h2.app.close() })
beforeEach(() => { h.reset(); h2.reset(); dv.cfg = { ...DV.cfg } })

const lay = (values: Record<string, string> = { cccd: '079 075 001 234', hoTen: TEN }) => h.app.inject({ method: 'POST', url: '/public/dich-vu/ho-tich/phieu', payload: { values, thu: h.giai() } })
const xem = (maXem: string) => h.app.inject({ method: 'GET', url: '/public/phieu/' + maXem })
const huy = (maXem: string) => h.app.inject({ method: 'POST', url: '/public/phieu/' + maXem + '/huy' })
const taiCho = (roles: string[], signedIn = true) => {
  h.state.user = { username: 'kiosk-1', roles }
  return h.app.inject({ method: 'POST', url: '/api/dich-vu/ho-tich/phieu', headers: signedIn ? { authorization: 'Bearer test' } : {}, payload: { values: { cccd: RAW, hoTen: TEN } } })
}
const starts = () => h.state.paths.filter((p) => p.path === '/workflow/runtime/process-instances' && p.method === 'POST')
const deletes = () => h.state.paths.filter((p) => p.method === 'DELETE').map((p) => p.path)
const everything = () => JSON.stringify([h.state.paths, h.so.rows])
// The case has ended: the runtime read answers what the real gateway throws for an upstream 404.
const daKetThuc = (pid: string) => { h.state.route = (path, o) => { if (path === '/workflow/runtime/process-instances/' + pid && !o.method) throw new HttpError(404, 'Nền tảng từ chối yêu cầu'); return undefined } }

test('taking a number starts the case with replaced values, and no raw value goes anywhere', async () => {
  const res = await lay()
  assert.equal(res.statusCode, 201)
  const body = res.json()
  assert.equal(body.so, 'A-001')
  assert.match(body.maXem, /^[0-9a-f]{32}$/)
  assert.equal(body.uuTien, false)
  const sent = starts()[0].body as { processDefinitionId: string; variables: { name: string; value: unknown }[] }
  const vars = Object.fromEntries(sent.variables.map((v) => [v.name, v.value]))
  assert.equal(sent.processDefinitionId, DV.definitionId)
  assert.equal(vars.cccd, '*********234')
  assert.equal(vars.hoTen, 'N. V. An')
  assert.match(String(vars.cccd_bam), /^[0-9a-f]{64}$/)
  assert.equal(vars.cccd_tuoi, new Date(Date.now() + 7 * 3_600_000).getUTCFullYear() - 1975)
  assert.equal(vars.uuTien, 50)
  assert.equal(vars.soPhieu, 'A-001')
  assert.ok(!('initiator' in vars), 'a public case has no initiator')
  assert.match(String(h.so.rows[0].process_instance_id), /^pi-\d+$/)
  assert.equal(h.so.rows[0].nguon, 'tu-xa')
  assert.ok(!everything().includes(RAW) && !everything().includes('075 001') && !everything().includes('Nguyễn'), 'no call and no row carries a raw value')
  assert.ok(!h.state.paths.some((p) => p.path.startsWith('/data/requests')), 'no request row')
})

test('the same identity again on the public door is refused, with no number and no token', async () => {
  await lay()
  const res = await lay()
  assert.equal(res.statusCode, 409)
  assert.equal(res.json().code, 'trung')
  assert.deepEqual(Object.keys(res.json()).sort(), ['code', 'message'])
  assert.equal(starts().length, 1)
})

test('someone already served takes a new number the same day', async () => {
  const first = (await lay()).json()
  daKetThuc(h.so.rows[0].process_instance_id as string)
  const again = await lay()
  assert.equal(again.statusCode, 201)
  assert.equal(again.json().so, 'A-002')
  assert.notEqual(again.json().maXem, first.maXem)
  assert.equal(h.so.rows[0].ket_qua, 'xong')
})

test('on-site issuing is for the starter groups, and a duplicate shows the number but never the token', async () => {
  assert.equal((await taiCho(['kiosk'], false)).statusCode, 401)
  assert.equal((await taiCho(['nhan-vien'])).statusCode, 403)
  assert.equal(starts().length, 0)
  const res = await taiCho(['kiosk'])
  assert.equal(res.statusCode, 201)
  assert.match(res.json().maXem, /^[0-9a-f]{32}$/)
  assert.equal(h.so.rows[0].nguon, 'tai-cho')
  const dup = await taiCho(['kiosk'])
  assert.equal(dup.statusCode, 200)
  assert.deepEqual(dup.json(), { so: 'A-001', uuTien: false, daCo: true })
})

test('a process that names no starter group issues on site to nobody', async () => {
  h.state.starters = []
  assert.equal((await taiCho(['kiosk'])).statusCode, 403)
  assert.equal(h.so.rows.length, 0)
})

test('the status page tells the place in line and nothing about the person', async () => {
  const { maXem } = (await lay()).json()
  const row = h.so.rows[0], pid = row.process_instance_id as string
  h.setPicture([viec('t-a', { so: 'A-900' }), viec('t-b', { so: 'A-901' }), viec('t-me', { pid, so: 'A-001' })])
  const waiting = await xem(maXem)
  assert.equal(waiting.json().trangThai, 'cho')
  assert.equal(waiting.json().truoc, 2)
  assert.deepEqual(Object.keys(waiting.json()).sort(), ['capNhat', 'dichVu', 'ma', 'so', 'trangThai', 'truoc', 'uuTien'])
  assert.ok(!waiting.body.includes(row.dinh_danh_bam as string) && !waiting.body.includes(pid) && !waiting.body.includes('*********234') && !waiting.body.includes('maXem'))
  h.setPicture([viec('t-me', { pid, so: 'A-001', nguoi: 'can-bo-1', quay: 'Quầy 3' })])
  const called = (await xem(maXem)).json()
  assert.equal(called.trangThai, 'duoc-goi')
  assert.equal(called.quay, 'Quầy 3')
  assert.ok(!JSON.stringify(called).includes('can-bo-1'), 'the staff account is not shown')
  assert.equal((await xem('khong-phai-ma')).statusCode, 404)
  assert.equal((await xem('a'.repeat(32))).statusCode, 404)
})

test('a ticket whose case is at an inbox step is being handled; one whose case ended is served', async () => {
  const a = (await lay()).json()
  const b = (await lay({ cccd: '079190001234', hoTen: 'Lê Thị Bê' })).json()
  // Older than the picture: a ticket a few seconds old reads as waiting whatever the picture says.
  for (const r of h.so.rows) r.tao_luc = new Date(Date.now() - 60_000).toISOString()
  daKetThuc(h.so.rows[1].process_instance_id as string)
  assert.equal((await xem(a.maXem)).json().trangThai, 'dang-xu-ly')
  assert.equal((await xem(b.maXem)).json().trangThai, 'xong')
  assert.equal(h.so.rows[1].ket_qua, 'xong')
  assert.equal(h.so.rows[0].ket_qua, null)
})

test('cancelling works only while waiting, and twice is harmless', async () => {
  const { maXem } = (await lay()).json()
  const row = h.so.rows[0], pid = row.process_instance_id as string
  h.setPicture([viec('t-me', { pid, nguoi: 'can-bo-1', quay: 'Quầy 3' })])
  const refused = await huy(maXem)
  assert.equal(refused.statusCode, 409)
  assert.equal(refused.json().code, 'da-goi')
  assert.equal(deletes().length, 0)
  // A case at an inbox step is in no line: it is being handled and cannot be cancelled either.
  h.setPicture([])
  const handled = await huy(maXem)
  assert.equal(handled.statusCode, 409)
  assert.equal(handled.json().code, 'da-goi')
  assert.equal(deletes().length, 0)
  h.setPicture([viec('t-me', { pid })])
  assert.equal((await huy(maXem)).statusCode, 200)
  assert.deepEqual(deletes(), ['/workflow/runtime/process-instances/' + pid + '?deleteReason=huy'])
  assert.equal(row.ket_qua, 'huy')
  assert.equal((await huy(maXem)).statusCode, 200)
  assert.equal(deletes().length, 1)
})

const hhmm = (min: number): string => { const m = ((min % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0') }

test('the list and the detail of a service', async () => {
  const list = await h.app.inject({ method: 'GET', url: '/public/dich-vu' })
  assert.equal(list.statusCode, 200)
  assert.deepEqual(list.json(), { dichVu: [{ ma: 'ho-tich', ten: 'Hộ tịch', moCua: true, gioMo: '00:00', gioDong: '23:59', conTuXa: 100 }] })
  const one = await h.app.inject({ method: 'GET', url: '/public/dich-vu/ho-tich' })
  assert.equal(one.statusCode, 200)
  const body = one.json()
  assert.equal(body.truong.length, 2)
  assert.deepEqual(body.truong.find((f: { id: string }) => f.id === 'cccd').caNhan, { kind: 'cccd', chars: 'digits', min: 12, max: 12 })
  assert.deepEqual(body.truong.find((f: { id: string }) => f.id === 'hoTen').caNhan, {})
  assert.deepEqual(body.tu, { phieu: 'số thứ tự', quay: 'quầy', nguoiGui: 'người gửi' })
  assert.equal(typeof body.thu.challenge, 'string')
  assert.equal((await h.app.inject({ method: 'GET', url: '/public/dich-vu/khong-co' })).statusCode, 404)
})

test('a missing, wrong or used proof of work starts nothing', async () => {
  const send = (thu?: unknown) => h.app.inject({ method: 'POST', url: '/public/dich-vu/ho-tich/phieu', payload: { values: { cccd: RAW, hoTen: TEN }, ...(thu !== undefined && { thu }) } })
  const used = h.giai()
  const tooLong = { challenge: used.challenge, nonce: 'x'.repeat(40) }       // never valid, whatever the challenge
  for (const thu of [undefined, tooLong]) {
    const res = await send(thu)
    assert.equal(res.statusCode, 400)
    assert.equal(res.json().code, 'thu-lai')
  }
  assert.equal((await send(used)).statusCode, 201)
  h.so.rows.length = 0
  const again = await send(used)
  assert.equal(again.statusCode, 400)
  assert.equal(again.json().code, 'thu-lai')
  assert.equal(starts().length, 1)
})

test('the remote cap refuses with the words for the counter', async () => {
  dv.cfg.tranTuXa = 1
  await lay()
  const res = await lay({ cccd: '079190001234', hoTen: 'Lê Thị Bê' })
  assert.equal(res.statusCode, 409)
  assert.equal(res.json().code, 'het-so')
  assert.equal(res.json().message, 'Đã hết số lấy từ xa hôm nay. Mời bạn đến trực tiếp để lấy số tại quầy.')
  assert.equal(starts().length, 1)
})

test('outside opening hours nothing is issued, and the message names both hours', async () => {
  const m = Math.floor((Date.now() + 7 * 3_600_000) / 60_000) % 1440
  dv.cfg.gioMo = hhmm(m + 120); dv.cfg.gioDong = hhmm(m + 180)
  const res = await lay()
  assert.equal(res.statusCode, 409)
  assert.equal(res.json().code, 'ngoai-gio')
  assert.ok(res.json().message.includes(dv.cfg.gioMo) && res.json().message.includes(dv.cfg.gioDong))
  assert.equal(h.so.rows.length, 0)
})

test('a malformed number or a missing field is refused before any row exists', async () => {
  const bad = await lay({ cccd: '123', hoTen: TEN })
  assert.equal(bad.statusCode, 400)
  assert.equal(bad.json().code, 'truong:cccd')
  const missing = await lay({ cccd: RAW })
  assert.equal(missing.statusCode, 400)
  assert.equal(h.so.rows.length, 0)
  assert.equal(starts().length, 0)
})

test('a form that asks for a file, a photo or a signature gives no number, whatever was sent', async (t) => {
  const form = (id: string) => [{ id: 'cccd', name: 'Số căn cước', writable: true, required: true, type: 'string' }, { id, name: 'Giấy tờ', writable: true, required: false, type: 'string' }]
  const kinds = (o: object) => bpmn(['quay1', 'Tiếp nhận']).replace('<startEvent', `<dataObject id="deviceFields"><extensionElements><flowable:value>${JSON.stringify(o)}</flowable:value></extensionElements></dataObject><startEvent`)
  const key = '0b6f3c1e-2d4a-4b8c-9e1f-3a5b7c9d1e2f/a.png'
  for (const [id, xml, value, status] of [['attachment', kinds({}), key, 409], ['anh', kinds({ anh: 'photo' }), JSON.stringify([key]), 409], ['ky', kinds({ ky: 'signature' }), key, 409], ['ghiChu', kinds({}), 'x', 201]] as const) {
    const x = await dungDichVu({ form: form(id), bpmnXml: xml })
    t.after(() => x.app.close())
    for (const values of [{ cccd: RAW }, { cccd: RAW, [id]: value }]) {
      x.reset()
      x.state.user = { username: 'kiosk-1', roles: ['kiosk'] }
      const doors = [await x.app.inject({ method: 'POST', url: '/public/dich-vu/ho-tich/phieu', payload: { values, thu: x.giai() } })]
      if (status === 409) doors.push(await x.app.inject({ method: 'POST', url: '/api/dich-vu/ho-tich/phieu', headers: { authorization: 'Bearer test' }, payload: { values } }))
      for (const res of doors) assert.equal(res.statusCode, status, id + ' ' + res.body)
      assert.equal(x.so.rows.length, status === 201 ? 1 : 0)
      assert.equal(x.state.paths.filter((p) => p.path === '/workflow/runtime/process-instances' && p.method === 'POST').length, status === 201 ? 1 : 0)
    }
  }
})

test('a release replaced or withdrawn since the list was read issues no number, and the next look reads the list again', async (t) => {
  const [old, released] = ['pfapp-1111111111111111:1:a', 'pfapp-1111111111111111:2:b']
  dv.definitionId = old
  const reset = t.mock.method(h.app.dichVu, 'reset')
  t.after(() => { dv.definitionId = DV.definitionId })
  let active: { definition: string }[] = [{ definition: released }]
  h.state.route = (path) => (path === '/data/rpc/studio_active' ? active : undefined)
  assert.equal((await lay()).statusCode, 409)
  active = []
  assert.equal((await lay()).statusCode, 403)
  assert.deepEqual([h.so.rows.length, starts().length, reset.mock.callCount()], [0, 0, 2])
  active = [{ definition: old }]
  assert.equal((await lay()).statusCode, 201)
  assert.equal(starts().length, 1)
})

test('when Flowable fails at the start the number is given back', async () => {
  h.state.route = (path, o) => { if (path === '/workflow/runtime/process-instances' && o.method === 'POST') throw new HttpError(500, 'Flowable hỏng') }
  const res = await lay()
  assert.equal(res.statusCode, 503)
  assert.equal(h.so.rows.length, 0)
})

test('a case that ends at once is refused and the ticket closed', async () => {
  h.state.route = (path, o) => (path === '/workflow/runtime/process-instances' && o.method === 'POST' ? { id: 'pi-x', ended: true } : undefined)
  const res = await lay()
  assert.equal(res.statusCode, 409)
  assert.equal(res.json().code, 'tu-choi')
  assert.equal(h.so.rows[0].ket_qua, 'tu-choi')
})

test('on-site issuing is not bound by the remote cap', async () => {
  dv.cfg.tranTuXa = 0
  assert.equal((await taiCho(['kiosk'])).statusCode, 201)
})

test('a waiting ticket shows its step only when the process has several', async () => {
  const take = async () => {
    const { maXem } = (await h2.app.inject({ method: 'POST', url: '/public/dich-vu/ho-tich/phieu', payload: { values: { cccd: RAW, hoTen: TEN }, thu: h2.giai() } })).json()
    return { maXem, pid: h2.so.rows[0].process_instance_id as string }
  }
  const { maXem, pid } = await take()
  h2.setPicture([viec('t-me', { pid, so: 'A-001', buocId: 'quay2', buoc: 'Khám' })])
  const res = (await h2.app.inject({ method: 'GET', url: '/public/phieu/' + maXem })).json()
  assert.deepEqual(res.buoc, { ten: 'Khám', thu: 2, tong: 2 })
  const { maXem: m1 } = await (async () => { h.setPicture([]); return (await lay()).json() })()
  h.setPicture([viec('t-1', { pid: h.so.rows[0].process_instance_id as string })])
  assert.ok(!('buoc' in (await xem(m1)).json()), 'a one-step process has no step counter')
})

test('the hall screen shows number and counter of the latest calls of the asked services, and nothing else', async () => {
  const KHAM = { ...structuredClone(DV), ma: 'kham-benh', key: 'kham-benh', ten: 'Khám bệnh', definitionId: 'kham-benh:1:b' }
  const h3 = await dungDichVu({ dichVu: [DV, KHAM] })
  try {
    h3.setPicture([
      viec('t1', { nguoi: 'can-bo-1', quay: 'Quầy 1', goiLuc: '2026-12-07T01:10:00.000Z', so: 'A-001' }),
      viec('t2', { nguoi: 'can-bo-2', quay: 'Quầy 2', goiLuc: '2026-12-07T01:12:00.000Z', so: 'A-002' }),
      viec('t3', { so: 'A-003' }),                                                        // waiting: not shown
      viec('t4', { nguoi: 'can-bo-3', quay: 'Phòng 5', goiLuc: '2026-12-07T01:11:00.000Z', so: 'B-001', definitionId: 'kham-benh:1:b' }),
      viec('t5', { nguoi: 'it-1', quay: 'Bàn IT', goiLuc: '2026-12-07T01:13:00.000Z', so: null, definitionId: 'ho-tro:2:c' }),   // internal: never shown
    ])
    const get = (url: string) => h3.app.inject({ method: 'GET', url })
    const one = (await get('/public/man-hinh?dv=ho-tich')).json()
    assert.deepEqual(one.goi, [{ so: 'A-002', quay: 'Quầy 2', luc: '2026-12-07T01:12:00.000Z' }, { so: 'A-001', quay: 'Quầy 1', luc: '2026-12-07T01:10:00.000Z' }])
    assert.deepEqual(Object.keys(one).sort(), ['capNhat', 'goi'])
    const both = (await get('/public/man-hinh?dv=ho-tich,kham-benh')).json()
    assert.deepEqual(both.goi.map((g: { so: string }) => g.so), ['A-002', 'B-001', 'A-001'])
    assert.equal((await get('/public/man-hinh')).statusCode, 400)
    assert.equal((await get('/public/man-hinh?dv=khong-co')).json().goi.length, 0)
  } finally { await h3.app.close() }
})

test('the pages have real paths, sent by the BFF like /v/:id', () => {
  for (const url of ['/dich-vu', '/dich-vu/:ma', '/phieu/:maXem', '/man-hinh']) assert.ok(h.app.hasRoute({ method: 'GET', url }), url)
})

test('the status answer names its service code, for the way back to the service page', async () => {
  const { maXem } = (await lay()).json()
  assert.equal((await xem(maXem)).json().ma, 'ho-tich')
})

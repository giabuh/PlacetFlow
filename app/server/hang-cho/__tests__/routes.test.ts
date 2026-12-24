// SPDX-License-Identifier: Apache-2.0
import { test, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { HttpError } from '../../errors.ts'
import { dungDichVu, viec, DV } from '../../../test/support/dich-vu.ts'

process.env.DINH_DANH_SECRET = 'khoa-thu'
const dv = structuredClone(DV)         // a test may declare more groups for its step
const h = await dungDichVu({ dichVu: [dv], user: { username: 'can-bo-1', roles: ['quay-ho-tich'] } })
after(() => h.app.close())
beforeEach(() => { h.reset(); dv.config = { ...DV.config } })

const goi = (url: string, payload?: Record<string, unknown>) => h.app.inject({ method: 'POST', url, headers: { authorization: 'Bearer test' }, ...(payload && { payload }) })
const writes = () => h.state.paths.filter((p) => p.method !== 'GET')
const claims = () => writes().filter((p) => /^\/workflow\/runtime\/tasks\/[^/]+$/.test(p.path) && (p.body as { action?: string } | undefined)?.action === 'claim')
const locals = (taskId: string) => writes().filter((p) => p.path === '/workflow/runtime/tasks/' + taskId + '/variables').map((p) => Object.fromEntries((p.body as { name: string; value: unknown }[]).map((v) => [v.name, v.value])))
const takeNumber = () => h.app.inject({ method: 'POST', url: '/public/dich-vu/ho-tich/phieu', payload: { values: { cccd: '079075001234', hoTen: 'Nguyễn Văn An' }, thu: h.giai() } })

test('the line shows only the roles of the caller, in call order, at most 20, and nothing about the person', async () => {
  h.setPicture([
    viec('t1', { so: 'A-001', taoLuc: '2026-12-07T01:00:00.000Z' }),
    viec('t2', { so: 'A-002', uuTien: 80, taoLuc: '2026-12-07T01:01:00.000Z' }),
    viec('t-khac', { so: 'B-001', nhom: ['quay-khac'] }),
    ...Array.from({ length: 24 }, (_, i) => viec('n' + i, { so: 'A-1' + i, taoLuc: '2026-12-07T02:' + String(i).padStart(2, '0') + ':00.000Z' })),
  ])
  const res = await h.app.inject({ method: 'GET', url: '/api/hang-cho', headers: { authorization: 'Bearer test' } })
  assert.equal(res.statusCode, 200)
  const body = res.json()
  assert.deepEqual(body.nhom, [{ ma: 'quay-ho-tich', cho: 26, uuTien: 1 }])
  assert.equal(body.dangGoi, null)
  assert.equal(body.cho.length, 20)
  assert.deepEqual(body.cho.slice(0, 2).map((c: { so: string }) => c.so), ['A-002', 'A-001'])
  assert.deepEqual(body.cho[0], { so: 'A-002', tieuDe: '', uuTien: true, taoLuc: '2026-12-07T01:01:00.000Z' })
  assert.ok(body.cho.every((c: object) => Object.keys(c).sort().join() === 'so,taoLuc,tieuDe,uuTien'))
  assert.ok(!res.body.includes('B-001') && !res.body.includes('pi-') && !res.body.includes('t-khac'))
})

test('calling the next claims the pick, writes the counter and time, and the next call follows the counter', async () => {
  h.setPicture([viec('t1', { so: 'A-001' }), viec('t2', { so: 'A-002', uuTien: 80 }), viec('t3', { so: 'A-003' })])
  const res = await goi('/api/hang-cho/goi', { quay: 'Quầy 3' })
  assert.equal(res.statusCode, 200)
  const task = res.json().task
  assert.equal(task.taskId, 't2')
  assert.equal(task.quay, 'Quầy 3')
  assert.equal(task.goiLai, 0)
  assert.deepEqual(claims().map((c) => [c.path, c.body]), [['/workflow/runtime/tasks/t2', { action: 'claim', assignee: 'can-bo-1' }]])
  const v = locals('t2')[0]
  assert.equal(v.quay, 'Quầy 3')
  assert.equal(new Date(v.goiLuc as string).toISOString(), v.goiLuc)
  assert.equal(h.dem.cua('quay-ho-tich'), 0)
  // Another counter: after one priority call, a normal person goes next.
  h.state.user = { username: 'can-bo-2', roles: ['quay-ho-tich'] }
  h.setPicture([viec('t1', { so: 'A-001' }), viec('t2', { so: 'A-002', uuTien: 80, nguoi: 'can-bo-1' }), viec('t3', { so: 'A-003' })])
  assert.equal((await goi('/api/hang-cho/goi', { quay: 'Quầy 4' })).json().task.taskId, 't1')
})

test('with several lines the first of the list is the one the next call takes', async () => {
  h.state.user = { username: 'can-bo-1', roles: ['quay-b', 'quay-a'] }
  h.setPicture([viec('a1', { so: 'A-001', nhom: ['quay-a'], taoLuc: '2026-12-07T02:00:00.000Z' }), viec('b1', { so: 'B-001', nhom: ['quay-b'], taoLuc: '2026-12-07T01:00:00.000Z' })])
  const res = await h.app.inject({ method: 'GET', url: '/api/hang-cho', headers: { authorization: 'Bearer test' } })
  assert.deepEqual(res.json().cho.map((c: { so: string }) => c.so), ['B-001', 'A-001'])
  assert.equal((await goi('/api/hang-cho/goi', { quay: 'Quầy 3' })).json().task.so, 'B-001')
})

test('one number at a time: a counter that holds a called number cannot call the next', async () => {
  h.setPicture([viec('t1', { nguoi: 'can-bo-1', quay: 'Quầy 3', so: 'A-001' }), viec('t2', { so: 'A-002' })])
  const res = await goi('/api/hang-cho/goi', { quay: 'Quầy 3' })
  assert.equal(res.statusCode, 409)
  assert.equal(res.json().code, 'dang-goi')
  assert.equal(claims().length, 0)
})

test('a lost race picks again; a claim that went through but was not answered is not claimed twice', async () => {
  h.setPicture([viec('t1', { so: 'A-001' }), viec('t2', { so: 'A-002' })])
  let failed = 0
  h.state.route = (path, o) => {
    if (path === '/workflow/runtime/tasks/t1' && o.method === 'POST' && !failed++) {
      h.setPicture([viec('t1', { so: 'A-001', nguoi: 'can-bo-2' }), viec('t2', { so: 'A-002' })])
      throw new HttpError(409, 'Nền tảng từ chối yêu cầu')
    }
    if (path === '/workflow/runtime/tasks/t1' && !o.method) return { id: 't1', assignee: 'can-bo-2' }
    return undefined
  }
  const res = await goi('/api/hang-cho/goi', { quay: 'Quầy 3' })
  assert.equal(res.json().task.taskId, 't2')
  assert.deepEqual(claims().map((c) => c.path), ['/workflow/runtime/tasks/t1', '/workflow/runtime/tasks/t2'])

  h.reset()
  h.setPicture([viec('t1', { so: 'A-001' }), viec('t2', { so: 'A-002' })])
  h.state.route = (path, o) => {
    if (path === '/workflow/runtime/tasks/t1' && o.method === 'POST') throw new HttpError(502, 'Nền tảng không trả lời')
    if (path === '/workflow/runtime/tasks/t1' && !o.method) return { id: 't1', assignee: 'can-bo-1' }
    return undefined
  }
  const again = await goi('/api/hang-cho/goi', { quay: 'Quầy 3' })
  assert.equal(again.json().task.taskId, 't1')
  assert.deepEqual(claims().map((c) => c.path), ['/workflow/runtime/tasks/t1'])
})

test('an empty line answers no task', async () => {
  assert.deepEqual((await goi('/api/hang-cho/goi', { quay: 'Quầy 3' })).json(), { task: null })
  assert.equal(claims().length, 0)
})

test('a counter label is required', async () => {
  h.setPicture([viec('t1')])
  for (const payload of [{}, { quay: '' }, { quay: '   ' }, { quay: 'Q'.repeat(41) }, { quay: 3 }]) assert.equal((await goi('/api/hang-cho/goi', payload)).statusCode, 400, JSON.stringify(payload))
  assert.equal(writes().length, 0)
  assert.equal((await goi('/api/hang-cho/goi', { quay: 'Q'.repeat(40) })).statusCode, 200)
})

test('calling again counts and renews the time', async () => {
  h.setPicture([viec('t1', { nguoi: 'can-bo-1', quay: 'Quầy 3', so: 'A-001', goiLai: 1, goiLuc: '2026-12-07T01:00:00.000Z' })])
  const res = await goi('/api/hang-cho/t1/goi-lai')
  assert.equal(res.statusCode, 200)
  assert.equal(res.json().task.goiLai, 2)
  const v = locals('t1')[0]
  assert.equal(v.goiLai, 2)
  assert.notEqual(v.goiLuc, '2026-12-07T01:00:00.000Z')
})

test('no-show needs a repeat call and a ticket, then ends the case as vang', async () => {
  const { maXem } = (await takeNumber()).json()
  const pid = h.so.rows[0].process_instance_id as string
  h.state.paths.length = 0
  h.setPicture([viec('t1', { pid, nguoi: 'can-bo-1', so: 'A-001', goiLai: 0 })])
  const early = await goi('/api/hang-cho/t1/vang')
  assert.equal(early.statusCode, 409)
  assert.equal(early.json().code, 'chua-goi-lai')
  assert.equal(writes().length, 0)
  h.setPicture([viec('t1', { pid, nguoi: 'can-bo-1', so: 'A-001', goiLai: 1 })])
  assert.equal((await goi('/api/hang-cho/t1/vang')).statusCode, 200)
  assert.deepEqual(writes().map((p) => [p.method, p.path]), [['DELETE', '/workflow/runtime/process-instances/' + pid + '?deleteReason=vang']])
  assert.equal(h.so.rows[0].ket_qua, 'vang')
  assert.ok(maXem)
  // A case with no ticket is an internal one: nothing is deleted.
  h.state.paths.length = 0
  h.setPicture([viec('t2', { nguoi: 'can-bo-1', goiLai: 1 })])
  const res = await goi('/api/hang-cho/t2/vang')
  assert.equal(res.statusCode, 409)
  assert.equal(res.json().code, 'khong-co-so')
  assert.equal(writes().length, 0)
})

test('back to the line only unclaims, and the next call starts fresh', async () => {
  h.setPicture([viec('t1', { nguoi: 'can-bo-1', quay: 'Quầy 3', so: 'A-001', goiLai: 3, doiChieu: 'khop' })])
  assert.equal((await goi('/api/hang-cho/t1/tra-ve')).statusCode, 200)
  assert.deepEqual(writes().map((p) => [p.method, p.path, p.body]), [['POST', '/workflow/runtime/tasks/t1', { action: 'claim', assignee: null }]])
  // The task comes back with its old local values: a new call resets the repeat count and the identity verdict.
  h.state.paths.length = 0
  h.setPicture([viec('t1', { so: 'A-001', goiLai: 3, doiChieu: 'khop' })])
  const task = (await goi('/api/hang-cho/goi', { quay: 'Quầy 5' })).json().task
  assert.equal(task.goiLai, 0)
  assert.equal(task.doiChieu, null)
  const v = locals('t1')[0]
  assert.equal(v.goiLai, 0)
  assert.equal(v.doiChieu, '')
  assert.equal(v.quay, 'Quầy 5')
})

test('a transfer goes only to another line of the same step', async () => {
  dv.config = { ...DV.config, hangCho: '{"quay1":{"groups":["quay-ho-tich","quay-khac"]}}' }
  h.setPicture([viec('t1', { nguoi: 'can-bo-1', so: 'A-001' })])
  for (const nhom of ['quay-la', 'quay-ho-tich', 3, undefined]) assert.equal((await goi('/api/hang-cho/t1/chuyen', { nhom })).statusCode, 400, String(nhom))
  assert.equal(writes().length, 0)
  assert.equal((await goi('/api/hang-cho/t1/chuyen', { nhom: 'quay-khac' })).statusCode, 200)
  assert.deepEqual(writes().map((p) => [p.method, p.path]), [
    ['POST', '/workflow/runtime/tasks/t1'],
    ['POST', '/workflow/runtime/tasks/t1/identitylinks'],
    ['DELETE', '/workflow/runtime/tasks/t1/identitylinks/groups/quay-ho-tich/candidate'],
    ['POST', '/workflow/runtime/tasks/t1/variables'],
  ])
  assert.deepEqual(writes()[0].body, { action: 'claim', assignee: null })
  assert.deepEqual(writes()[1].body, { group: 'quay-khac', type: 'candidate' })
  assert.deepEqual(locals('t1')[0], { nhom: 'quay-khac' })
})

test('a transfer whose new group cannot be added keeps the old group', async () => {
  dv.config = { ...DV.config, hangCho: '{"quay1":{"groups":["quay-ho-tich","quay-khac"]}}' }
  h.setPicture([viec('t1', { nguoi: 'can-bo-1', so: 'A-001' })])
  h.state.route = (path, o) => { if (path.endsWith('/identitylinks') && o.method === 'POST') throw new Error('flowable down') }
  assert.ok((await goi('/api/hang-cho/t1/chuyen', { nhom: 'quay-khac' })).statusCode >= 500)
  assert.ok(!writes().some((p) => p.method === 'DELETE'), 'no old group was dropped')
})

test('two calls of one person at once: one claims, the other finds a number held', async () => {
  h.setPicture([viec('t1', { so: 'A-001' }), viec('t2', { so: 'A-002' })])
  const before = h.dem.cua('quay-ho-tich')
  h.state.route = (path, o) => {
    if (path === '/workflow/runtime/tasks/t1' && o.method === 'POST') h.setPicture([viec('t1', { so: 'A-001', nguoi: 'can-bo-1' }), viec('t2', { so: 'A-002' })])
    return undefined
  }
  const res = await Promise.all([goi('/api/hang-cho/goi', { quay: 'Quầy 3' }), goi('/api/hang-cho/goi', { quay: 'Quầy 3' })])
  assert.deepEqual(res.map((r) => r.statusCode).sort(), [200, 409])
  assert.equal(claims().length, 1)
  assert.equal(h.dem.cua('quay-ho-tich'), before + 1, 'the counter advanced once')
})

test('if the counter and time cannot be written, the claim is given back and the counter does not advance', async () => {
  h.setPicture([viec('t1', { so: 'A-001' })])
  const before = h.dem.cua('quay-ho-tich')
  h.state.route = (path, o) => { if (path === '/workflow/runtime/tasks/t1/variables' && o.method === 'POST') throw new Error('flowable down') }
  const res = await goi('/api/hang-cho/goi', { quay: 'Quầy 3' })
  assert.ok(res.statusCode >= 500)
  assert.deepEqual(claims().map((c) => (c.body as { assignee: string | null }).assignee), ['can-bo-1', null])
  assert.equal(h.dem.cua('quay-ho-tich'), before)
})

test('marking priority takes a code from the list, records it first, then raises the case and the task', async () => {
  h.setPicture([viec('t1', { pid: 'pi-1', nguoi: 'can-bo-1', so: 'A-001' }), viec('t2', { pid: 'pi-2', nguoi: 'can-bo-1', so: null })])
  for (const lyDo of [undefined, '', 'Người cao tuổi', 'tuy-y', 7]) assert.equal((await goi('/api/hang-cho/t1/uu-tien', { lyDo })).statusCode, 400, String(lyDo))
  assert.equal(writes().length, 0)
  assert.equal((await goi('/api/hang-cho/t1/uu-tien', { lyDo: 'nguoi-cao-tuoi' })).statusCode, 200)
  assert.deepEqual(writes().map((p) => [p.method, p.path, p.body]), [
    ['POST', '/data/rpc/ghi_uu_tien', { p: { so_phieu: 'A-001', nguoi: 'can-bo-1', ly_do: 'nguoi-cao-tuoi' } }],
    ['PUT', '/workflow/runtime/process-instances/pi-1/variables', [{ name: 'uuTien', type: 'long', value: 80 }]],
    ['PUT', '/workflow/runtime/tasks/t1', { priority: 80 }],
  ])
  h.state.paths.length = 0
  await goi('/api/hang-cho/t2/uu-tien', { lyDo: 'khac' })
  assert.deepEqual((writes()[0].body as { p: object }).p, { so_phieu: 'ho-tich/t2', nguoi: 'can-bo-1', ly_do: 'khac' })
})

test('if the ledger refuses, nothing is raised', async () => {
  h.setPicture([viec('t1', { pid: 'pi-1', nguoi: 'can-bo-1', so: 'A-001' })])
  h.state.route = (path) => { if (path === '/data/rpc/ghi_uu_tien') throw new HttpError(500, 'Nền tảng từ chối yêu cầu'); return undefined }
  assert.equal((await goi('/api/hang-cho/t1/uu-tien', { lyDo: 'khac' })).statusCode, 500)
  assert.deepEqual(writes().map((p) => p.path), ['/data/rpc/ghi_uu_tien'])
})

test('comparing identity keeps the verdict and nothing of the scanned number', async () => {
  await h.app.inject({ method: 'POST', url: '/public/dich-vu/ho-tich/phieu', payload: { values: { cccd: '079075001234', hoTen: 'Nguyễn Văn An' }, thu: h.giai() } })
  h.setPicture([viec('t1', { pid: h.so.rows[0].process_instance_id as string, nguoi: 'can-bo-1', so: 'A-001' })])
  h.state.paths.length = 0
  assert.deepEqual((await goi('/api/hang-cho/t1/doi-chieu', { so: '079 075 001 234' })).json(), { khop: true })
  assert.deepEqual((await goi('/api/hang-cho/t1/doi-chieu', { so: '079075009999' })).json(), { khop: false })
  const verdicts = writes().filter((p) => p.path === '/workflow/runtime/tasks/t1/variables').map((p) => (p.body as { name: string; value: unknown }[])[0])
  assert.deepEqual(verdicts.map((v) => [v.name, v.value]), [['doiChieu', 'khop'], ['doiChieu', 'khong-khop']])
  const all = JSON.stringify(h.state.paths)
  assert.ok(!all.includes('079075001234') && !all.includes('075 001') && !all.includes('079075009999'))
})

test('comparing identity needs a ticket and a readable number', async () => {
  h.setPicture([viec('t2', { nguoi: 'can-bo-1', so: 'A-002' })])
  const none = await goi('/api/hang-cho/t2/doi-chieu', { so: '079075001234' })
  assert.equal(none.statusCode, 409)
  assert.equal(none.json().code, 'khong-co-so')
  assert.equal((await goi('/api/hang-cho/t2/doi-chieu', { so: '' })).statusCode, 400)
  assert.equal(writes().length, 0)
})

test('every action on a number the caller did not call changes nothing', async () => {
  h.setPicture([viec('t-khac', { nguoi: 'can-bo-2', quay: 'Quầy 1', so: 'A-001', goiLai: 1 }), viec('t-cho', { so: 'A-002' })])
  const actions: [string, Record<string, unknown>?][] = [['goi-lai'], ['vang'], ['tra-ve'], ['chuyen', { nhom: 'quay-ho-tich' }], ['uu-tien', { lyDo: 'nguoi-cao-tuoi' }], ['doi-chieu', { so: '079075001234' }]]
  for (const task of ['t-khac', 't-cho', 't-khong-co']) {
    for (const [action, body] of actions) {
      const res = await goi('/api/hang-cho/' + task + '/' + action, body)
      assert.equal(res.statusCode, task === 't-khong-co' ? 404 : 403, task + ' ' + action)
    }
  }
  assert.equal(writes().length, 0)
  assert.equal((await h.app.inject({ method: 'POST', url: '/api/hang-cho/goi', payload: { quay: 'Quầy 3' } })).statusCode, 401)
})

test('task-local variables are created, and updated one by one when they already exist (Flowable has no PUT on the collection)', async () => {
  h.setPicture([viec('t1', { nguoi: 'can-bo-1', quay: 'Quầy 3', so: 'A-001' })])
  h.state.route = (path, o) => {
    if (path === '/workflow/runtime/tasks/t1/variables' && o.method === 'POST' && (o.body as unknown[]).length > 1) throw new HttpError(409, 'đã có')
    if (path === '/workflow/runtime/tasks/t1/variables/goiLai') throw new HttpError(404, 'chưa có')
    return undefined
  }
  assert.equal((await goi('/api/hang-cho/t1/goi-lai')).statusCode, 200)
  assert.deepEqual(writes().map((p) => [p.method, p.path, (p.body as { name?: string }[] | { name: string })]).map(([m, p, b]) => [m, p, Array.isArray(b) ? b.map((v) => v.name) : (b as { name: string }).name]), [
    ['POST', '/workflow/runtime/tasks/t1/variables', ['goiLuc', 'goiLai']],
    ['PUT', '/workflow/runtime/tasks/t1/variables/goiLuc', 'goiLuc'],
    ['PUT', '/workflow/runtime/tasks/t1/variables/goiLai', 'goiLai'],
    ['POST', '/workflow/runtime/tasks/t1/variables', ['goiLai']],
  ])
})

test('a counter sees its line before the first number of the day', async () => {
  h.setPicture([])
  const body = (await h.app.inject({ method: 'GET', url: '/api/hang-cho', headers: { authorization: 'Bearer test' } })).json()
  assert.deepEqual(body.nhom, [{ ma: 'quay-ho-tich', cho: 0, uuTien: 0 }])
  assert.equal(body.dangGoi, null)
  h.state.user = { username: 'nguoi-ngoai', roles: ['sinh-vien'] }
  assert.deepEqual((await h.app.inject({ method: 'GET', url: '/api/hang-cho', headers: { authorization: 'Bearer test' } })).json().nhom, [])
})

test('a called number lists where it may be transferred, and only those are accepted', async () => {
  const haiQuay = { ...DV, config: { ...DV.config, hangCho: '{"quay1":{"groups":["quay-ho-tich","quay-tu-phap"]},"phong":{"from":"phongKham"}}' } }
  const h2 = await dungDichVu({ user: { username: 'can-bo-1', roles: ['quay-ho-tich'] }, dichVu: [haiQuay] })
  try {
    h2.setPicture([viec('t1', { nguoi: 'can-bo-1', quay: 'Quầy 3', so: 'A-001' })])
    const line = (await h2.app.inject({ method: 'GET', url: '/api/hang-cho', headers: { authorization: 'Bearer test' } })).json()
    assert.deepEqual(line.dangGoi.chuyenToi, ['quay-tu-phap'])
    const chuyen = (nhom: string) => h2.app.inject({ method: 'POST', url: '/api/hang-cho/t1/chuyen', headers: { authorization: 'Bearer test' }, payload: { nhom } })
    assert.equal((await chuyen('quay-ho-tich')).statusCode, 400, 'its own group is not a target')
    assert.equal((await chuyen('nhom-la')).statusCode, 400)
    assert.equal((await chuyen('quay-tu-phap')).statusCode, 200)
  } finally { await h2.app.close() }
})

test('a step that takes its group from a variable shows its rooms from the start of the day, transfers between them and takes the variable along', async () => {
  dv.config = { ...DV.config, hangCho: '{"quay1":{"groups":["quay-ho-tich"]},"kham":{"from":"phong","among":["phong-kham-ngoai","phong-kham-noi"]},"khamLai":{"from":"phong","among":["phong-kham-ngoai","phong-kham-noi"]}}' }
  const xem = async () => (await h.app.inject({ method: 'GET', url: '/api/hang-cho', headers: { authorization: 'Bearer test' } })).json()
  h.state.user = { username: 'bs-noi', roles: ['phong-kham-noi'] }
  assert.deepEqual((await xem()).nhom, [{ ma: 'phong-kham-noi', cho: 0, uuTien: 0 }], 'an empty room is still a line')
  h.setPicture([viec('t1', { buocId: 'kham', nhom: ['phong-kham-noi'], nguoi: 'bs-noi', so: 'K-001' }), viec('t2', { buocId: 'quay1', nguoi: 'can-bo-1', so: 'K-002' })])
  assert.deepEqual((await xem()).dangGoi.chuyenToi, ['phong-kham-ngoai'])
  for (const nhom of ['quay-ho-tich', 'phong-kham-noi', 'phong-la']) assert.equal((await goi('/api/hang-cho/t1/chuyen', { nhom })).statusCode, 400, nhom)
  assert.equal((await goi('/api/hang-cho/t1/chuyen', { nhom: 'phong-kham-ngoai' })).statusCode, 200)
  const w = writes(), put = w.findIndex((x) => x.method === 'PUT')
  assert.deepEqual([w[put].path, w[put].body], ['/workflow/runtime/process-instances/pi-t1/variables', [{ name: 'phong', type: 'string', value: 'phong-kham-ngoai' }]])
  assert.ok(put < w.findIndex((x) => x.path.endsWith('/identitylinks')), 'the variable is written before the task moves')
  h.state.user = { username: 'can-bo-1', roles: ['quay-ho-tich'] }
  assert.deepEqual((await xem()).dangGoi.chuyenToi, [], 'a fixed-group step has no other line')
  assert.equal((await goi('/api/hang-cho/t2/chuyen', { nhom: 'phong-kham-noi' })).statusCode, 400, 'never to the line of another step')
})

test('a transfer whose variable cannot be written moves nothing', async () => {
  dv.config = { ...DV.config, hangCho: '{"kham":{"from":"phong","among":["phong-kham-ngoai","phong-kham-noi"]}}' }
  h.state.user = { username: 'bs-noi', roles: ['phong-kham-noi'] }
  h.setPicture([viec('t1', { buocId: 'kham', nhom: ['phong-kham-noi'], nguoi: 'bs-noi', so: 'K-001' })])
  h.state.route = (path, o) => { if (path.endsWith('/variables') && o.method === 'PUT') throw new Error('flowable down') }
  assert.ok((await goi('/api/hang-cho/t1/chuyen', { nhom: 'phong-kham-ngoai' })).statusCode >= 500)
  assert.deepEqual(writes().filter((x) => x.method !== 'PUT'), [], 'still called by the same person, in the same line')
})

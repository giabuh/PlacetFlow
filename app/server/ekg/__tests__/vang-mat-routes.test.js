// SPDX-License-Identifier: Apache-2.0
// The routes of spec 8 (C3) through the real app with a fake gateway and a fake Keycloak.
import { isLimited } from '../hop-den-routes.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../../index.js'

const bpmn = (task, mgr = 'ban-giam-doc') => `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="x">
<process id="p"><dataObject id="quanLyNhom" name="quanLyNhom"><extensionElements><flowable:value>${mgr}</flowable:value></extensionElements></dataObject><startEvent id="s"/>${task}<endEvent id="e"/></process></definitions>`
const XML = {
  'a:1': bpmn('<userTask id="tp" name="Trưởng phòng duyệt" flowable:candidateGroups="${grp}"/><userTask id="bgd" name="BGD duyệt" flowable:candidateGroups="ban-giam-doc"/>'),
  'b:1': bpmn('<userTask id="kt" name="Kế toán duyệt" flowable:candidateGroups="ke-toan"/>', 'qt-b'),
}
const USERS = {
  'ban-giam-doc': [{ username: 'giamdoc', firstName: 'Văn', lastName: 'Lê', enabled: true }],
  'tp-mkt': [{ username: 'tp.mkt', firstName: 'Hà', lastName: 'Hoàng', enabled: true }, { username: 'old', firstName: 'X', lastName: 'Y', enabled: false },
    { username: 'service-account-x', enabled: true }],
  'ke-toan': [{ username: 'kt1', firstName: 'An', lastName: 'Ngô', enabled: true }, { username: 'kt2', firstName: 'Bình', lastName: 'Ngô', enabled: true }],
}
const vars = (o) => Object.entries(o).map(([name, value]) => ({ name, value }))

async function harness(t, roles = ['ban-giam-doc']) {
  const state = { down: false, seen: [], total: 1 }
  const gw = async (_t, path, opts = {}) => {
    if (state.down) throw Object.assign(new Error('x'), { detail: 'down' })
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/workflow/repository/process-definitions?latest')) return state.empty ? { data: [] } : { data: [{ id: 'a:1', key: 'a', name: 'Quy trình A' }, { id: 'b:1', key: 'b', name: 'Quy trình B' }] }
    if (path.includes('/resourcedata')) return XML[decodeURIComponent(path.split('/')[4])]
    if (path === '/workflow/query/historic-process-instances') {
      state.seen.push(['hist', opts.body.processDefinitionKey, opts.body.size])
      return { total: state.total, data: opts.body.processDefinitionKey === 'a'
        ? [{ id: 'p1', variables: vars({ title: 'Mua', initiator: 'nv', grp: 'tp-mkt' }) }] : [{ id: 'p2', variables: vars({ title: 'Chi' }) }] }
    }
    if (path === '/workflow/query/tasks') {
      return { total: 1, data: opts.body.processDefinitionKey === 'a'
        ? [{ id: 't1', processInstanceId: 'p1', taskDefinitionKey: 'tp', assignee: null, createTime: '2026-11-05T00:00:00Z' },
          ...(state.old ? [{ id: 't4', processInstanceId: 'p1', taskDefinitionKey: 'gone', assignee: state.old === 'assigned' ? 'giamdoc' : null, createTime: '2026-11-03T00:00:00Z' }] : []),
          ...(state.assigned ? [{ id: 't3', processInstanceId: 'p1', taskDefinitionKey: 'bgd', assignee: 'giamdoc', createTime: '2026-11-04T00:00:00Z' }] : [])]
        : [{ id: 't2', processInstanceId: 'p2', taskDefinitionKey: 'kt', assignee: null, createTime: '2026-11-05T00:00:00Z' }] }
    }
    if (path.startsWith('/data/vai_tro')) return [{ ma: 'tp-mkt', ten: 'Trưởng phòng Marketing' }, { ma: 'ban-giam-doc', ten: 'Ban giám đốc' }]
    if (path.startsWith('/data/ns_don_vi')) return [{ ma_dv: 'mkt', nhom_truong: 'tp-mkt' }, { ma_dv: 'x', nhom_truong: null }, ...(state.badHead ? [{ ma_dv: 'y', nhom_truong: '../admin' }] : [])]
    if (path === '/data/rpc/ekg_quyet_dinh_theo_nguoi') {
      state.seen.push(['rpc', opts.body.p.tu.length])
      return [{ username: 'giamdoc', quy_trinh: 'a', so: 9 }, { username: 'giamdoc', quy_trinh: 'b', so: 4 }, { username: 'kt1', quy_trinh: 'zz', so: 50 }]
    }
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const idp = async (path) => {
    state.idpSeen?.push(path)
    if (state.kc500) return { status: 500, body: {} }
    const m = /^\/roles\/([^/]+)\/users/.exec(path)
    return m && USERS[m[1]] ? { status: 200, body: USERS[m[1]] } : { status: 404, body: {} }
  }
  const app = await buildApp({ logger: false, gw, idp, bffToken: async () => 'svc', ekgSync: { run: async () => ({}), touch() {}, start() {} },
    verifyUser: async () => ({ username: 'u', roles: state.roles ?? roles, token: 'user' }) })
  t.after(() => app.close())
  const call = (url) => app.inject({ url, headers: { authorization: 'Bearer x' } })
  return { state, call }
}

test('staff and system administrators get 403', async (t) => {
  const { state, call } = await harness(t)
  for (const roles of [['nhan-vien'], ['quan-tri-he-thong']]) {
    state.roles = roles
    for (const url of ['/api/vang-mat', '/api/vang-mat/thu?nguoi=giamdoc&soNgay=5']) {
      const res = await call(url)
      assert.equal(res.statusCode, 403)
      assert.equal(res.json().message, 'Chỉ ban giám đốc và quản trị quy trình được dùng chức năng này')
    }
  }
})

test('the leader sees key people with the variable group resolved from instance variables', async (t) => {
  const { state, call } = await harness(t)
  const res = await call('/api/vang-mat')
  assert.equal(res.statusCode, 200, res.body)
  const b = res.json()
  assert.deepEqual(b.processes.map((p) => p.key), ['a', 'b'])
  assert.equal(b.limited, false)
  const tp = b.vaiTro.find((r) => r.ma === 'tp-mkt')
  assert.deepEqual([tp.ten, tp.muc, tp.dangCho, tp.nguoi.map((n) => n.username)], ['Trưởng phòng Marketing', 'mot-nguoi', 1, ['tp.mkt']])
  assert.equal(b.vaiTro.find((r) => r.ma === 'giamdoc'), undefined)
  assert.equal(b.vaiTro.find((r) => r.ma === 'ban-giam-doc').quyetDinh90, 13)
  assert.equal(b.vaiTro.find((r) => r.ma === 'ke-toan').ten, 'ke-toan')
  assert.deepEqual(b.nguoi.map((n) => n.username), ['tp.mkt', 'giamdoc', 'kt1', 'kt2'].sort((x, y) => b.nguoi.findIndex((n) => n.username === x) - b.nguoi.findIndex((n) => n.username === y)))
  assert.equal(b.nguoi.find((n) => n.username === 'tp.mkt').name, 'Hoàng Hà')
  assert.deepEqual(b.nguoi.find((n) => n.username === 'tp.mkt').vaiTro, ['tp-mkt'])
  assert.ok(!b.nguoi.some((n) => n.username === 'old' || n.username.startsWith('service-')))
  assert.deepEqual(state.seen.filter((s) => s[0] === 'hist').map((s) => s[2]), [1000, 1000])
  assert.deepEqual(state.seen.find((s) => s[0] === 'rpc'), ['rpc', 10])
})

test('a process administrator sees only managed processes and their decision counts', async (t) => {
  const { state, call } = await harness(t)
  state.roles = ['quan-tri-quy-trinh', 'qt-b'] // manages b only
  const b = (await call('/api/vang-mat')).json()
  assert.deepEqual(b.processes.map((p) => p.key), ['b'])
  assert.deepEqual(b.vaiTro.map((r) => r.ma), ['ke-toan'])
  assert.equal(b.vaiTro[0].quyetDinh90, 0)
})

test('the simulation lists a stalled request and adds role labels', async (t) => {
  const { call } = await harness(t)
  const res = await call('/api/vang-mat/thu?nguoi=tp.mkt&soNgay=5')
  assert.equal(res.statusCode, 200, res.body)
  const r = res.json()
  assert.equal(r.tac.length, 1)
  assert.equal(r.tac[0].title, 'Mua')
  assert.match(r.tac[0].lyDo, /Chỉ Hoàng Hà giữ vai trò Trưởng phòng Marketing/)
  const gd = (await call('/api/vang-mat/thu?nguoi=giamdoc&soNgay=9')).json()
  assert.deepEqual(gd.duBao[0].motMinh, [{ ma: 'ban-giam-doc', ten: 'Ban giám đốc' }])
  assert.equal(gd.duBao[0].duKien, 1)
  const kt = (await call('/api/vang-mat/thu?nguoi=kt1&soNgay=2')).json()
  assert.deepEqual(kt.coNguoiThay, [{ ma: 'ke-toan', ten: 'ke-toan', count: 1, thay: ['Ngô Bình'] }])
  assert.equal(kt.limited, false)
})

test('limited when a Flowable query holds more than 1000', async (t) => {
  const { state, call } = await harness(t)
  state.total = 1001
  assert.equal((await call('/api/vang-mat/thu?nguoi=kt1&soNgay=2')).json().limited, true)
})

test('bad input is 400', async (t) => {
  const { call } = await harness(t)
  const bad = ['', '?soNgay=5', '?nguoi=&soNgay=5', '?nguoi=a,b,c,d,e,f&soNgay=5', '?nguoi=nobody&soNgay=5', '?nguoi=Tp.Mkt&soNgay=5', '?nguoi=tp.mkt,tp.mkt&soNgay=5',
    '?nguoi=tp.mkt&soNgay=0', '?nguoi=tp.mkt&soNgay=31', '?nguoi=tp.mkt&soNgay=1.5', '?nguoi=tp.mkt&soNgay=x', '?nguoi=old&soNgay=5', '?nguoi=constructor&soNgay=5', '?nguoi=__proto__&soNgay=5']
  for (const q of bad) {
    const res = await call(`/api/vang-mat/thu${q}`)
    assert.equal(res.statusCode, 400, q)
    assert.equal(res.json().message, 'Thiếu hoặc sai thông tin')
  }
})

test('a gateway failure is 502', async (t) => {
  const { state, call } = await harness(t)
  state.down = true
  for (const url of ['/api/vang-mat', '/api/vang-mat/thu?nguoi=kt1&soNgay=2']) {
    const res = await call(url)
    assert.equal(res.statusCode, 502)
    assert.equal(res.json().message, 'Chưa đọc được dữ liệu vắng mặt, hãy thử lại sau')
  }
})

test('Keycloak failing is 502', async (t) => {
  const { state, call } = await harness(t)
  state.kc500 = true
  const res = await call('/api/vang-mat')
  assert.equal(res.statusCode, 502)
  assert.equal(res.json().message, 'Chưa đọc được dữ liệu vắng mặt, hãy thử lại sau')
})

test('no watchable process answers 200 with empty lists', async (t) => {
  const { state, call } = await harness(t)
  state.empty = true
  const b = (await call('/api/vang-mat')).json()
  assert.deepEqual([b.processes, b.nguoi, b.vaiTro], [[], [], []])
  assert.equal((await call('/api/vang-mat/thu?nguoi=giamdoc&soNgay=5')).statusCode, 400)
})

test('a person who holds a role only in a process the viewer cannot watch is 400', async (t) => {
  const { state, call } = await harness(t)
  state.roles = ['quan-tri-quy-trinh', 'qt-b']
  assert.equal((await call('/api/vang-mat/thu?nguoi=tp.mkt&soNgay=5')).statusCode, 400)
})

test('an assigned task of an absent person is a stalled row', async (t) => {
  const { state, call } = await harness(t)
  state.assigned = true
  const r = (await call('/api/vang-mat/thu?nguoi=giamdoc&soNgay=5')).json()
  assert.ok(r.tac.some((x) => x.processInstanceId === 'p1' && x.lyDo === 'Đã giao cho Lê Văn'), JSON.stringify(r.tac))
})

test('a task at a step the latest version lacks is unknown, or stalled when assigned to an absent person', async (t) => {
  const { state, call } = await harness(t)
  state.old = 'open'
  assert.equal((await call('/api/vang-mat/thu?nguoi=kt1&soNgay=2')).json().chuaRo, 1)
  state.old = 'assigned'
  const r = (await call('/api/vang-mat/thu?nguoi=giamdoc&soNgay=5')).json()
  const row = r.tac.find((x) => x.processInstanceId === 'p1' && x.buoc === '')
  assert.deepEqual([row?.quyTrinh, row?.quyTrinhTen, row?.lyDo], ['a', 'Quy trình A', 'Đã giao cho Lê Văn'])
})

test('a unit head role that is not a plain role name never reaches Keycloak', async (t) => {
  const { state, call } = await harness(t)
  state.badHead = true
  const asked = []
  const seen = state.idpSeen = asked
  const b = (await call('/api/vang-mat')).json()
  assert.ok(!b.vaiTro.some((r) => r.ma.includes('.') || r.ma.includes('/')))
  assert.ok(!asked.some((p) => p.includes('admin')), asked.join())
  assert.ok(seen.length > 0)
})

test('isLimited: one rule for both screens', () => {
  const rows = (n) => ({ data: Array.from({ length: n }) })
  assert.equal(isLimited({ ...rows(1000), total: 1000 }, 1000), false)
  assert.equal(isLimited({ ...rows(1000), total: 1001 }, 1000), true)
  assert.equal(isLimited(rows(1000), 1000), true)
  assert.equal(isLimited(rows(999), 1000), false)
  assert.equal(isLimited({ ...rows(1000), total: null }, 1000), true)
})

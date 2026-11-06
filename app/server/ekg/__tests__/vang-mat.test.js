// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stepsOf, reviewRoles, rolesOfTask, keyPeople, simulate } from '../vang-mat.js'

const xml = readFileSync(new URL('../../../processes/doanh-nghiep/mua-sam.bpmn20.xml', import.meta.url), 'utf8')
const steps = stepsOf([{ key: 'mua-sam', name: 'Mua sắm', xml }])
const step = (id) => steps.find((s) => s.buoc === id)

test('stepsOf reads the real mua-sam BPMN', () => {
  assert.equal(step('tpReview').variable, 'cb_nhom_truong_don_vi')
  assert.deepEqual(step('tpReview').roles, [])
  assert.deepEqual(step('bgdReview').roles, ['ban-giam-doc'])
  assert.equal(step('bgdReview').variable, null)
  assert.equal(step('supplement').initiator, true)
  assert.equal(step('tpReview').initiator, false)
  assert.equal(step('tpReview').ten, 'Trưởng phòng duyệt')
  assert.equal(step('tpReview').quyTrinh, 'mua-sam')
  assert.equal(step('tpReview').quyTrinhTen, 'Mua sắm')
})

test('stepsOf splits comma groups and keeps only plain role names', () => {
  const x = `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"><process id="p"><userTask id="a" flowable:candidateGroups="x-1, y2,${'${v}'}"/></process></definitions>`
  const [s] = stepsOf([{ key: 'p', name: 'P', xml: x }])
  assert.deepEqual(s.roles, ['x-1', 'y2'])
  assert.equal(s.ten, 'a')
})

test('reviewRoles', () => {
  assert.deepEqual(reviewRoles(steps, ['tp-mkt', '', 'tp-kd', null]), ['ban-giam-doc', 'tp-kd', 'tp-mkt'])
  assert.deepEqual(reviewRoles([step('bgdReview')], ['tp-kd']), ['ban-giam-doc'])
})

test('rolesOfTask', () => {
  assert.deepEqual(rolesOfTask({}, step('tpReview'), { cb_nhom_truong_don_vi: 'tp-mkt' }), ['tp-mkt'])
  assert.equal(rolesOfTask({}, step('tpReview'), {}), null)
  assert.equal(rolesOfTask({}, step('tpReview'), { cb_nhom_truong_don_vi: '' }), null)
  assert.deepEqual(rolesOfTask({}, step('bgdReview'), {}), ['ban-giam-doc'])
  assert.deepEqual(rolesOfTask({}, { roles: ['a'], variable: 'v' }, {}), ['a'])
  assert.deepEqual(rolesOfTask({}, step('supplement'), {}), [])
})

const H = (u, name = u) => ({ username: u, name })
const holders = { 'ban-giam-doc': [H('gd', 'Giam Doc')], 'tp-mkt': [H('tm', 'Thu Ha'), H('tm2', 'Phu')], 'tp-kd': [] }
const mk = (id, key, over = {}, vars = {}) => ({
  task: { id, processInstanceId: 'i' + id, taskDefinitionKey: key, assignee: null, createTime: '2026-11-0' + id, ...over },
  step: step(key), vars: { title: 'R' + id, initiator: 'nv', ...vars },
})
const roles = ['ban-giam-doc', 'tp-kd', 'tp-mkt']

test('keyPeople sorts by risk and counts', () => {
  const tasks = [mk(1, 'tpReview', {}, { cb_nhom_truong_don_vi: 'tp-kd' }), mk(2, 'bgdReview'), mk(3, 'bgdReview', { assignee: 'gd' })]
  const rows = keyPeople({ steps, roles, holders, tasks, decisions: { gd: 6, tm: 2, tm2: 1 }, unitHeads: ['ban-giam-doc', 'tp-kd', 'tp-mkt'] })
  assert.deepEqual(rows.map((r) => [r.ma, r.muc]), [['tp-kd', 'khong-ai'], ['ban-giam-doc', 'mot-nguoi'], ['tp-mkt', 'du']])
  const bgd = rows[1]
  assert.equal(bgd.dangCho, 1)
  assert.equal(bgd.quyetDinh90, 6)
  assert.deepEqual(bgd.nguoi, [H('gd', 'Giam Doc')])
  assert.equal(rows[0].dangCho, 1)
  assert.equal(rows[2].quyetDinh90, 3)
  assert.deepEqual(rows[2].buoc, [{ quyTrinh: 'mua-sam', ten: 'Trưởng phòng duyệt' }])
  assert.deepEqual(bgd.buoc.map((b) => b.ten).sort(), ['Ban Giám đốc duyệt', 'Trưởng phòng duyệt'])
})

test('keyPeople orders mot-nguoi by dangCho + quyetDinh90 and ties by ma', () => {
  const hs = { a: [H('u1')], b: [H('u2')], c: [H('u3')] }
  const rows = keyPeople({ steps: [], roles: ['c', 'b', 'a'], holders: hs, tasks: [], decisions: { u2: 5 } })
  assert.deepEqual(rows.map((r) => r.ma), ['b', 'a', 'c'])
})

const names = { gd: 'Giam Doc', tm: 'Thu Ha', tm2: 'Phu', nv: 'Nhan Vien' }
const sim = (absent, tasks, extra = {}) => simulate({ absent, soNgay: 5, steps, roles, holders, tasks, decisions: { gd: 18, tm: 9, tm2: 9 }, names, ...extra })

test('simulate: assigned to an absent person', () => {
  const r = sim(['gd'], [mk(3, 'bgdReview', { assignee: 'gd' })])
  assert.equal(r.tac.length, 1)
  assert.equal(r.tac[0].lyDo, 'Đã giao cho Giam Doc')
  assert.equal(r.tac[0].title, 'R3')
  assert.equal(r.tac[0].processInstanceId, 'i3')
  assert.equal(r.tac[0].quyTrinh, 'mua-sam')
  assert.equal(r.tac[0].buoc, 'Ban Giám đốc duyệt')
  assert.equal(r.tac[0].since, '2026-11-03')
  assert.equal(r.tong.tac, 1)
})

test('simulate: unassigned, all holders absent', () => {
  const r = sim(['gd'], [mk(2, 'bgdReview')])
  assert.equal(r.tac[0].lyDo, 'Chỉ Giam Doc giữ vai trò ban-giam-doc')
})

test('simulate: another holder present moves the work', () => {
  const r = sim(['tm'], [mk(1, 'tpReview', {}, { cb_nhom_truong_don_vi: 'tp-mkt' })])
  assert.equal(r.tac.length, 0)
  assert.deepEqual(r.coNguoiThay, [{ ma: 'tp-mkt', count: 1, thay: ['Phu'] }])
})

test('simulate: two absent people sharing a role stall it', () => {
  const r = sim(['tm', 'tm2'], [mk(1, 'tpReview', {}, { cb_nhom_truong_don_vi: 'tp-mkt' })])
  assert.equal(r.tac.length, 1)
  assert.match(r.tac[0].lyDo, /^Chỉ (Thu Ha, Phu|Phu, Thu Ha) giữ vai trò tp-mkt$/)
})

test('simulate: no holder at all is tacSan, unresolved variable is chuaRo', () => {
  const r = sim(['gd'], [mk(1, 'tpReview', {}, { cb_nhom_truong_don_vi: 'tp-kd' }), mk(2, 'tpReview')])
  assert.equal(r.tacSan, 1)
  assert.equal(r.chuaRo, 1)
  assert.equal(r.tac.length, 0)
})

test('simulate: initiator step assigned to an absent requester', () => {
  const r = sim(['nv'], [mk(4, 'supplement', { assignee: 'nv' })])
  assert.equal(r.tac[0].lyDo, 'Nhan Vien phải tự bổ sung')
  assert.equal(r.tac[0].initiator, 'nv')
})

test('simulate: tac is newest first', () => {
  const r = sim(['gd'], [mk(1, 'bgdReview'), mk(5, 'bgdReview')])
  assert.deepEqual(r.tac.map((t) => t.since), ['2026-11-05', '2026-11-01'])
})

test('simulate: forecast for a sole holder, a shared role and two absent sharers', () => {
  const a = sim(['gd'], [])
  assert.deepEqual(a.duBao, [{ username: 'gd', name: 'Giam Doc', quyetDinh90: 18, duKien: 1, motMinh: ['ban-giam-doc'], thay: [] }])
  assert.equal(a.tong.duKien, 1)
  const b = sim(['tm'], [])
  assert.deepEqual(b.duBao[0], { username: 'tm', name: 'Thu Ha', quyetDinh90: 9, duKien: 0, motMinh: [], thay: ['Phu'] })
  const c = sim(['tm', 'tm2'], [])
  assert.deepEqual(c.duBao.map((d) => [d.username, d.duKien, d.motMinh]), [['tm', 1, ['tp-mkt']], ['tm2', 1, ['tp-mkt']]])
  assert.deepEqual(c.nguoi, [H('tm', 'Thu Ha'), H('tm2', 'Phu')])
  assert.equal(c.soNgay, 5)
})

test('keyPeople gives variable-group steps only to unit head roles', () => {
  const args = { steps, roles: ['ban-giam-doc', 'tp-mkt'], holders, tasks: [], decisions: {} }
  const bgd = (r) => r.find((x) => x.ma === 'ban-giam-doc').buoc.map((b) => b.ten)
  assert.deepEqual(bgd(keyPeople({ ...args, unitHeads: ['tp-mkt'] })), ['Ban Giám đốc duyệt'])
  assert.deepEqual(bgd(keyPeople({ ...args, unitHeads: ['tp-mkt', 'ban-giam-doc'] })).sort(), ['Ban Giám đốc duyệt', 'Trưởng phòng duyệt'])
  assert.deepEqual(keyPeople({ ...args, unitHeads: [] }).find((x) => x.ma === 'tp-mkt').buoc, [])
})

test('simulate: multi-role task moves under every role with a present holder', () => {
  const st = { quyTrinh: 'p', quyTrinhTen: 'P', buoc: 's', ten: 's', roles: ['A', 'B'], variable: null, initiator: false }
  const t = { task: { id: '1', processInstanceId: 'i1', taskDefinitionKey: 's', assignee: null, createTime: 'x' }, step: st, vars: {} }
  const base = { soNgay: 5, steps: [st], roles: ['A', 'B'], tasks: [t], decisions: {}, names: {} }
  const r = simulate({ ...base, absent: ['a'], holders: { A: [H('a')], B: [H('b')] } })
  assert.equal(r.tac.length, 0)
  assert.deepEqual(r.coNguoiThay, [{ ma: 'B', count: 1, thay: ['b'] }])
  // a role missing from holders is simply empty
  const m = simulate({ ...base, absent: ['a'], holders: { A: [H('a')] } })
  assert.equal(m.tac.length, 1)
  assert.equal(m.tac[0].lyDo, 'Chỉ a giữ vai trò A, B')
  assert.equal(simulate({ ...base, absent: ['a', 'a'], holders: { A: [H('a')], B: [H('b')] } }).nguoi.length, 1)
})

test('simulate: assigned to a present person is not stalled nor moved', () => {
  const r = simulate({ absent: ['gd'], soNgay: 5, steps, roles, holders, tasks: [mk(3, 'bgdReview', { assignee: 'other' })], decisions: {}, names })
  assert.equal(r.tac.length, 0)
  assert.deepEqual(r.coNguoiThay, [])
})

test('simulate: role labels in lyDo', () => {
  const r = sim(['gd'], [mk(2, 'bgdReview')], { roleNames: { 'ban-giam-doc': 'Ban giám đốc' } })
  assert.equal(r.tac[0].lyDo, 'Chỉ Giam Doc giữ vai trò Ban giám đốc')
})

test('simulate: forecast rounds q * soNgay / 90', () => {
  const r = simulate({ absent: ['gd'], soNgay: 27, steps, roles, holders, tasks: [], decisions: { gd: 185 }, names })
  assert.equal(r.duBao[0].duKien, 56)
})

test('tasks without a step: unassigned ones are unknown, assigned ones of an absent person still stall', () => {
  const bad = [{ task: { id: '9', assignee: 'gd', processInstanceId: 'x', createTime: '2026-11-01' }, step: null, vars: { title: 'Cũ' } },
    { task: { id: '8', assignee: null, processInstanceId: 'y' }, step: null, vars: {} }]
  assert.doesNotThrow(() => keyPeople({ steps, roles, holders, tasks: bad, decisions: {} }))
  const r = sim(['gd'], bad)
  assert.equal(r.chuaRo, 1)
  assert.deepEqual(r.tac.map((t) => [t.buoc, t.title, t.lyDo]), [['', 'Cũ', `Đã giao cho ${names.gd}`]])
  assert.deepEqual(rolesOfTask({}, step('tpReview'), { cb_nhom_truong_don_vi: ' a, ,b ' }), ['a', 'b'])
})

test('prototype keys are never read as data', () => {
  const r = simulate({ absent: ['constructor'], soNgay: 5, steps, roles: ['toString'], holders: { toString: [{ username: 'constructor', name: 'X' }] }, tasks: [], decisions: {}, names: {} })
  assert.equal(r.duBao[0].quyetDinh90, 0)
  assert.equal(r.nguoi[0].name, 'constructor')
  assert.deepEqual(keyPeople({ steps, roles: ['constructor'], holders: {}, tasks: [], decisions: {} }).map((k) => k.muc), ['khong-ai'])
})

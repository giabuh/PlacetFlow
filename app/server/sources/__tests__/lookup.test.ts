// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runLookups, typed, lookupHandler } from '../lookup.ts'
import type { GwOptions } from '../../infra/platform.ts'
import { reasonsOf, executeDecision } from '../../workflow/rules.ts'
import { SOURCES, ENTERPRISE_SOURCES } from '../../../test/support/test-sources.ts'

const vars = {
  initiator: 'nv.hcth', soTien: 5,
  lookup_1_cb: 'can_bo:ma_cb=initiator',
  lookup_2_dm: 'dinh_muc_con_lai:don_vi=cb_don_vi',
}

test('lookups run in order, a later one keyed by an earlier column, every registered column set', async () => {
  const paths: string[] = []
  const gw = async (_svc: string, path: string) => {
    paths.push(path)
    if (path.startsWith('/data/can_bo?')) return [{ ma_cb: 'nv.hcth', ho_ten: 'Đỗ Minh Hải', don_vi: 'hcth', bo_mon: '', chuc_vu: 'Chuyên viên', nhom_truong_don_vi: 'tp-hcth', extra: 'ignored' }]
    if (path.startsWith('/data/dinh_muc_con_lai?')) return [{ don_vi: 'hcth', han_muc: 50000000, nguong_truong_phong: 20000000, da_duyet: 0, con_lai: 50000000 }]
    throw new Error(path)
  }
  const out = await runLookups(gw, 'svc', vars, SOURCES)
  assert.deepEqual(paths, ['/data/can_bo?ma_cb=eq.nv.hcth&limit=2', '/data/dinh_muc_con_lai?don_vi=eq.hcth&limit=2'])
  const byName = Object.fromEntries(out.map((v) => [v.name, v]))
  assert.deepEqual(byName.cb_found, { name: 'cb_found', type: 'boolean', value: true })
  assert.deepEqual(byName.dm_con_lai, { name: 'dm_con_lai', type: 'long', value: 50000000 })
  assert.equal(byName.cb_extra, undefined, 'only registered columns')
  assert.equal(out.length, 2 + 6 + 7)
})

test('a missing row or a null value still sets every column, with a typed default', async () => {
  const gw = async (_svc: string, path: string) => (path.startsWith('/data/can_bo?') ? [{ ma_cb: 'x', ho_ten: null, don_vi: '' }] : [])
  const out = Object.fromEntries((await runLookups(gw, 'svc', { ...vars, initiator: 'x' }, SOURCES)).map((v) => [v.name, v.value]))
  assert.equal(out.cb_found, true)
  assert.equal(out.cb_ho_ten, '')
  assert.equal(out.dm_found, false)
  assert.equal(out.dm_con_lai, 0)
  assert.equal(out.dm_nguong_truong_phong, 0)
})

test('an empty key skips the query; an unregistered source fails loudly; values are URL-encoded', async () => {
  const paths: string[] = []
  const gw = async (_svc: string, path: string) => { paths.push(path); return [] }
  await runLookups(gw, 'svc', { lookup_1_cb: 'can_bo:ma_cb=initiator', initiator: 'a&b=c' }, SOURCES)
  assert.deepEqual(paths, ['/data/can_bo?ma_cb=eq.a%26b%3Dc&limit=2'])
  paths.length = 0
  await runLookups(gw, 'svc', { lookup_1_cb: 'can_bo:ma_cb=initiator', initiator: '' }, SOURCES)
  assert.deepEqual(paths, [])
  await assert.rejects(runLookups(gw, 'svc', { lookup_1_x: 'documents:id=initiator', initiator: 'a' }, SOURCES), /not a registered source/)
})

test('inherited properties are not registered sources or columns', async () => {
  const gw = async () => { throw new Error('must not query') }
  await assert.rejects(runLookups(gw, 'svc', { lookup_1_x: 'constructor:ma_cb=initiator', initiator: 'a' }, SOURCES), /not a registered source/)
  await assert.rejects(runLookups(gw, 'svc', { lookup_1_x: 'can_bo:constructor=initiator', initiator: 'a' }, SOURCES), /not a registered source/)
})

test('typed variables and rule helpers', async () => {
  assert.deepEqual(typed('a', 2.5, 'number'), { name: 'a', type: 'double', value: 2.5 })
  assert.deepEqual(typed('a', NaN, 'number'), { name: 'a', type: 'long', value: 0 })
  assert.deepEqual(typed('a', Infinity, 'number'), { name: 'a', type: 'long', value: 0 })
  assert.deepEqual(typed('a', 'abc', 'number'), { name: 'a', type: 'long', value: 0 })
  assert.deepEqual(typed('a', '7', 'number'), { name: 'a', type: 'long', value: 7 })
  assert.deepEqual(typed('a', 'true', 'boolean'), { name: 'a', type: 'boolean', value: true })
  assert.deepEqual(typed('a', 'x', 'boolean'), { name: 'a', type: 'boolean', value: false })
  assert.deepEqual(reasonsOf([{ reason: 'A' }, { reason: '' }, {}, null]), ['A'])
  assert.deepEqual(reasonsOf(undefined), [])
  const gw = async (_svc: string, path: string, opts?: GwOptions) => {
    assert.equal(path, '/workflow-dmn/dmn-rule/execute')
    assert.deepEqual(opts!.body, { decisionKey: 'k__1', inputVariables: [{ name: 'a', type: 'long', value: 1 }] })
    return { resultVariables: [[{ name: 'reason', type: 'string', value: 'R' }]] }
  }
  assert.deepEqual(await executeDecision(gw, 'svc', 'k__1', [{ name: 'a', type: 'long', value: 1 }]), [{ reason: 'R' }])
})

test('a key column that matches more than one row fails loudly', async () => {
  const gw = async () => [{ ma_cb: 'a', don_vi: 'k' }, { ma_cb: 'b', don_vi: 'k' }]
  await assert.rejects(runLookups(gw, 'svc', { lookup_1_cb: 'can_bo:don_vi=initiator', initiator: 'k' }, SOURCES), /lookup cb: can_bo\.don_vi matched more than one row/)
})

const noQuery = async () => { throw new Error('must not query') }
const lookupHp = async (key: unknown) => Object.fromEntries((await runLookups(noQuery, 'svc', { lookup_1_hp: 'hoc_phan:so_tin_chi=k', k: key }, SOURCES)).map((v) => [v.name, v.value]))

test('a non-numeric key for a number column cannot match: no query, not found, typed defaults', async () => {
  for (const key of ['abc', 'NaN', 'Infinity', '1.5', '1e3', ' ', '99999999999999999999']) {
    const out = await lookupHp(key)
    assert.equal(out.hp_found, false)
    assert.equal(out.hp_so_tin_chi, 0)
    assert.equal(out.hp_ten_hp, '')
  }
})

test('a non-boolean key for a boolean column cannot match: no query, not found', async () => {
  const out = Object.fromEntries((await runLookups(noQuery, 'svc', { lookup_1_sv: 'students:disciplined=k', k: 'yes' }, SOURCES)).map((v) => [v.name, v.value]))
  assert.equal(out.sv_found, false)
  assert.equal(out.sv_disciplined, false)
  const paths: string[] = []
  await runLookups(async (_s: string, p: string) => { paths.push(p); return [] }, 'svc', { lookup_1_sv: 'students:disciplined=k', k: 'false' }, SOURCES)
  assert.deepEqual(paths, ['/data/students?disciplined=eq.false&limit=2'])
})

test('a key longer than 200 characters cannot match: no query, not found', async () => {
  const out = Object.fromEntries((await runLookups(noQuery, 'svc', { lookup_1_cb: 'can_bo:ma_cb=k', k: 'ể'.repeat(201) }, SOURCES)).map((v) => [v.name, v.value]))
  assert.equal(out.cb_found, false)
  assert.equal(out.cb_ho_ten, '')
})

test('boolean typing reads the string "false" as false; an unknown kind fails loudly', async () => {
  assert.equal(typed('a', 'false', 'boolean').value, false)
  assert.equal(typed('a', 'true', 'boolean').value, true)
  assert.equal(typed('a', true, 'boolean').value, true)
  assert.equal(typed('a', 1, 'boolean').value, false)
  const sources = { v: { view: 'v', cot: { id: { kieu: 'text' }, d: { kieu: 'date' } } } }
  await assert.rejects(runLookups(async () => [], 'svc', { lookup_1_x: 'v:id=k', k: 'a' }, sources), /lookup x: v\.d has unknown kind date/)
})

test('lookupHandler loads the registry with a service token and returns the lookup variables', async () => {
  const calls: [string, string][] = []
  const deps = {
    bffToken: async () => 'tok',
    gw: async (svc: string, path: string) => {
      calls.push([svc, path])
      if (path === '/data/nguon_du_lieu') return Object.values(SOURCES)
      if (path.startsWith('/data/can_bo?')) return [{ ma_cb: 'nv.hcth', ho_ten: 'Đỗ Minh Hải' }]
      throw new Error(path)
    },
  }
  const logs: unknown[][] = []
  const out = await lookupHandler({ info: (...a) => logs.push(a) }, deps)({ id: 'j1' }, { initiator: 'nv.hcth', lookup_1_cb: 'can_bo:ma_cb=initiator' })
  assert.deepEqual(calls, [['tok', '/data/nguon_du_lieu'], ['tok', '/data/can_bo?ma_cb=eq.nv.hcth&limit=2']])
  assert.equal(out.find((v) => v.name === 'cb_ho_ten')!.value, 'Đỗ Minh Hải')
  assert.equal(out.length, 7)
  assert.deepEqual(logs, [[{ job: 'j1', variables: 7 }, 'lookup done']])
})

test('mh_ncc_mst: a hit returns without health check; a miss returns not-found when healthy and throws 503 when an active external source failed refresh', async () => {
  const v = { lookup_1_ncc: 'mh_ncc_mst:mst=mstNcc', mstNcc: '9900100002' }
  const hitCalls: string[] = []
  const hitOut = await runLookups(async (_s: string, path: string) => {
    hitCalls.push(path)
    return [{ mst: '9900100002', ma_ncc: 'NCC-02', ten: 'Công ty B' }]
  }, 'svc', v, ENTERPRISE_SOURCES)
  assert.deepEqual(hitCalls, ['/data/mh_ncc_mst?mst=eq.9900100002&limit=2'])
  assert.equal(hitOut.find((x) => x.name === 'ncc_found')!.value, true)

  const missOk = await runLookups(async (_s: string, path: string) => {
    if (path.startsWith('/data/mh_ncc_mst?')) return []
    if (path === '/data/rpc/mh_ncc_mst_loi') return null
    throw new Error(path)
  }, 'svc', { ...v, mstNcc: '0310999888' }, ENTERPRISE_SOURCES)
  assert.equal(missOk.find((x) => x.name === 'ncc_found')!.value, false)

  await assert.rejects(
    runLookups(async (_s: string, path: string) => {
      if (path.startsWith('/data/mh_ncc_mst?')) return []
      if (path === '/data/rpc/mh_ncc_mst_loi') {
        return { view: 'ngoai_nha_cung_cap', nhan: 'Nhà cung cấp (phần mềm Mua hàng)', loi: 'Không tìm thấy máy chủ của link' }
      }
      throw new Error(path)
    }, 'svc', { ...v, mstNcc: '0310999888' }, ENTERPRISE_SOURCES),
    (err: { status?: number; message: string }) => err.status === 503 && /làm mới thất bại.*chưa thể kết luận mã số thuế chưa đăng ký/.test(err.message),
  )
})

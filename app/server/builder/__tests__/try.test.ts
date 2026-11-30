// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { tryVariables, trySteps, draftXml, runDrafts, cleanupDrafts, cleanupDraftsLater } from '../try.ts'
import { build } from '../build.ts'
import { normalizeSpec } from '../spec-normalize.ts'
import { validateBpmn } from '../../workflow/validate.ts'
import { parseXml } from '../../workflow/bpmn.ts'
import { flowGraph, planSteps } from '../../workflow/progress.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { GwOptions } from '../../infra/platform.ts'
import type { ProcessSpec, TryVariable } from '../types.ts'

const load = (path: string) => normalizeSpec(JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')))
const company = () => load('../../../examples/specs/company.json')
const budget = () => load('../../../processes/specs/duyet-to-trinh.json')
const syllabus = () => load('../../../processes/specs/duyet-de-cuong.json')
const minimal = () => load('../../../examples/specs/minimal.json')
const vars = (list: TryVariable[]) => Object.fromEntries(list.map((v) => [v.name, v.value]))
const silent = { info() {}, warn() {}, error() {} }

const ROW = { cb_found: true, cb_ma_cb: 'a', cb_ho_ten: 'b', cb_don_vi: 'c', cb_bo_mon: 'd', cb_chuc_vu: 'e', cb_nhom_truong_don_vi: 'f' }

test('variables: fields typed by kind, initiator always the caller, every registered column sent', () => {
  const { variables, errors, defaults } = tryVariables(company(), SOURCES, { values: { title: 'x', muc1: '5', initiator: 'khac' }, looked: ROW, username: 'toi' })
  assert.deepEqual([errors, defaults], [[], []])
  const v = vars(variables)
  assert.deepEqual([v.initiator, v.muc1, v.cb_found, v.cb_nhom_truong_don_vi], ['toi', 5, true, 'f'])
  assert.equal(variables.find((x) => x.name === 'muc1')!.type, 'long')
})

test('variables: a missing field, an enum value that does not exist, and an unanswered lookup each answer on their own field', () => {
  assert.deepEqual(tryVariables(company(), SOURCES, { values: { title: 'x' }, looked: {}, username: 'toi' }).errors.map((e) => e.field), ['values.muc1', 'looked.cb_found'])
  const { errors, variables } = tryVariables(budget(), SOURCES, { values: { title: 'x', hangMuc: 'khong', soTien: 1, note: 'n' }, looked: { cb_found: false, dm_found: false }, username: 'toi' })
  assert.deepEqual(errors.map((e) => e.field), ['values.hangMuc'])
  assert.ok(!variables.some((v) => v.name === 'note'), 'an optional field is not an input')
})

// Review Focus 4: a person types an amount the way they write it. typed() would turn it into 0, a false pass.
test('variables: an amount with thousands separators is refused on its field, never read as 0', () => {
  assert.deepEqual(tryVariables(company(), SOURCES, { values: { title: 'x', muc1: '1.000.000' }, looked: { cb_found: false }, username: 'toi' }).errors.map((e) => e.field), ['values.muc1'])
  const column = tryVariables(budget(), SOURCES, { values: { title: 'x', hangMuc: 'thiet-bi', soTien: 5 }, looked: { cb_found: true, cb_don_vi: 'x', dm_found: true, dm_con_lai: '1.000.000' }, username: 'toi' })
  assert.ok(column.defaults.includes('dm_con_lai'), 'an unreadable column is listed as a default')
  assert.equal(vars(column.variables).dm_con_lai, 0)
})

test('variables: a row the route read decides found, over anything typed', () => {
  const read = tryVariables(company(), SOURCES, { values: { title: 'x', muc1: 1 }, looked: { cb_found: false }, username: 'toi', rows: { cb: { ho_ten: 'T', nhom_truong_don_vi: 'tp' } } })
  assert.deepEqual([vars(read.variables).cb_found, vars(read.variables).cb_nhom_truong_don_vi], [true, 'tp'])
  const none = tryVariables(company(), SOURCES, { values: { title: 'x', muc1: 1 }, looked: ROW, username: 'toi', rows: { cb: null } })
  assert.equal(vars(none.variables).cb_found, false)
})

test('steps: skip on onlyIf, stop at issuing after an escalateIf that does not match, a groupFrom step shows the group', () => {
  const ids = (spec: ProcessSpec, v: Record<string, unknown>) => trySteps(spec, v).map((s) => s.id)
  assert.deepEqual(ids(budget(), { capDuyet: 'truong-phong', cb_nhom_truong_don_vi: 'tp-x' }), ['tpReview', 'issue'])
  assert.deepEqual(ids(budget(), { capDuyet: 'ban-giam-doc' }), ['bgdReview', 'issue'])
  assert.deepEqual(ids(company(), { cb_found: true }), ['buoc1Review', 'issue'])
  assert.deepEqual(ids(company(), { cb_found: false }), ['buoc2Review', 'issue'])
  assert.deepEqual(ids(syllabus(), { hp_found: true }), ['tbmReview', 'pdtReview', 'issue'])
  assert.deepEqual(ids(syllabus(), { hp_found: false }), ['pdtReview', 'issue'])
  assert.equal(trySteps(budget(), { capDuyet: 'truong-phong', cb_nhom_truong_don_vi: 'tp-x' })[0].group, 'tp-x')
  assert.deepEqual(trySteps(minimal(), {}).at(-1), { id: 'issue', name: 'Cấp phiếu xác nhận', group: '' })
})

test('T13 steps: a listed escalateIf goes on at any of its levels and stops at the others', () => {
  const s = budget()
  delete s.approvals[0].onlyIf
  s.approvals[0].escalateIf!.value = ['ban-giam-doc', 'truong-phong']
  const ids = (v: Record<string, unknown>) => trySteps(s, v).map((x) => x.id)
  assert.deepEqual(ids({ capDuyet: 'truong-phong' }), ['tpReview', 'bgdReview', 'issue'])
  assert.deepEqual(ids({ capDuyet: 'ban-giam-doc' }), ['tpReview', 'bgdReview', 'issue'])
  assert.deepEqual(ids({ capDuyet: 'khac' }), ['tpReview', 'issue'])
})

test('steps are a subset of the review and issue nodes of the built graph, in graph order', () => {
  const answers = [{ capDuyet: 'truong-phong' }, { capDuyet: 'ban-giam-doc' }, { cb_found: true }, { cb_found: false }, { hp_found: true }, { hp_found: false }, {}]
  for (const spec of [load('../../../processes/specs/xac-nhan-sinh-vien.json'), syllabus(), budget(), company(), minimal()]) {
    const order = planSteps(flowGraph(parseXml(build(spec, SOURCES).bpmn))).map((s) => s.id)
    for (const a of answers) {
      const positions = trySteps(spec, a).map((s) => order.indexOf(s.id))
      assert.ok(positions.every((p) => p >= 0), `${spec.key}: ${JSON.stringify(a)}`)
      assert.deepEqual(positions, [...positions].sort((x, y) => x - y), `${spec.key}: ${JSON.stringify(a)}`)
    }
  }
})

function fakeDmn(failExecute?: string) {
  const calls: Array<[string, string, GwOptions]> = []
  const gw = async (_svc: string, path: string, opts: GwOptions = {}) => {
    calls.push([opts.method ?? 'GET', path, opts])
    if (path === '/workflow-dmn/dmn-repository/deployments' && opts.method === 'POST') return { id: `dep${calls.length}` }
    if (path === '/workflow-dmn/dmn-rule/execute') {
      if (failExecute) throw Object.assign(new Error('x'), { detail: failExecute })
      return { resultVariables: (opts.body as { decisionKey: string }).decisionKey.endsWith('_capDuyet') ? [[{ name: 'capDuyet', value: 'truong-phong' }, { name: 'lyDoChuyenCap', value: '' }]] : [[{ name: 'reason', value: 'Lý do' }]] }
    }
    if (opts.method === 'DELETE') return null
    throw new Error(`Unexpected ${path}`)
  }
  return { gw, calls }
}

test('a draft table is deployed alone under a random valid key, run with every input, and deleted', async () => {
  const spec = budget()
  const built = build(spec, SOURCES)
  const { gw, calls } = fakeDmn()
  const inputs: TryVariable[] = [{ name: 'x', type: 'string', value: 'y' }]
  const out = await runDrafts(gw, 's', built.dmns, validateBpmn(built.bpmn, SOURCES), inputs, silent)
  assert.deepEqual(out, { dieuKien: [{ reason: 'Lý do' }], capDuyet: [{ capDuyet: 'truong-phong', lyDoChuyenCap: '' }] })
  const posts = calls.filter(([m, p]) => m === 'POST' && p.endsWith('/deployments'))
  assert.equal(posts.length, 2, 'one deployment per table')
  const names = posts.map(([, , o]) => ([...(o.form as FormData).values()][0] as File).name)
  for (const n of names) assert.match(n, /^nhap_[0-9a-f]{32}_(dieuKien|capDuyet)\.dmn$/)
  const executed = calls.filter(([, p]) => p.endsWith('/execute')).map(([, , o]) => o.body as { decisionKey: string; inputVariables: TryVariable[] })
  assert.match(executed[0].decisionKey, /^nhap_[0-9a-f]{32}_dieuKien$/)
  assert.deepEqual(executed[0].inputVariables, inputs)
  assert.equal(calls.filter(([m]) => m === 'DELETE').length, 2)
  const xml = await ([...(posts[0][2].form as FormData).values()][0] as File).text()
  assert.match(xml, /^<definitions /, 'no comment before the root, or Flowable picks the wrong schema')
})

test('a failed run still deletes what it deployed, and a deleted draft reads as a plain message', async () => {
  const built = build(budget(), SOURCES)
  const { gw, calls } = fakeDmn('POST /workflow-dmn/dmn-rule/execute -> 400 {"exception":"No decision found for key: nhap_x."}')
  await assert.rejects(runDrafts(gw, 's', built.dmns, validateBpmn(built.bpmn, SOURCES), [], silent), (e: { status?: number; message?: string }) => e.status === 409 && /chạy thử lại/.test(e.message!))
  assert.equal(calls.filter(([m]) => m === 'DELETE').length, 1)
})

test('cleanup deletes only exact draft names older than 10 minutes', async () => {
  const hex = 'a'.repeat(32)
  const now = Date.parse('2026-11-02T10:00:00Z')
  const old = '2026-11-02T09:00:00Z'
  const deleted: Array<string | undefined> = []
  const gw = async (_s: string, path: string, opts: GwOptions = {}) => {
    if (opts.method === 'DELETE') { deleted.push(path.split('/').at(-1)); return null }
    return { data: [{ id: 'keep1', name: 'nhap_kho.dmn', deploymentTime: old }, { id: 'keep2', name: `nhap_${hex}_khac.dmn`, deploymentTime: old }, { id: 'keep3', name: `nhap_${hex}_dieuKien.dmn`, deploymentTime: '2026-11-02T09:55:00Z' },
      { id: 'keep4', name: `xnhap_${hex}_dieuKien.dmn`, deploymentTime: old }, { id: 'keep5', name: `nhap_${hex}_dieuKien.dmn`, deploymentTime: 'khong-phai-ngay' }, { id: 'gone1', name: `nhap_${hex}_dieuKien.dmn`, deploymentTime: old }, { id: 'gone2', name: `nhap_${hex}_capDuyet.dmn`, deploymentTime: old }] }
  }
  await cleanupDrafts(gw, 's', silent, now)
  assert.deepEqual(deleted, ['gone1', 'gone2'])
})

test('cleanup: one failed delete is logged and does not stop the others', async () => {
  const hex = 'a'.repeat(32)
  const old = '2026-11-02T09:00:00Z'
  const deleted: Array<string | undefined> = []
  const warned: unknown[] = []
  const gw = async (_s: string, path: string, opts: GwOptions = {}) => {
    if (opts.method !== 'DELETE') return { data: [{ id: 'bad', name: `nhap_${hex}_dieuKien.dmn`, deploymentTime: old }, { id: 'good', name: `nhap_${hex}_capDuyet.dmn`, deploymentTime: old }] }
    if (path.endsWith('/bad')) throw new Error('flowable down')
    deleted.push(path.split('/').at(-1))
    return null
  }
  await cleanupDrafts(gw, 's', { ...silent, warn: (o) => warned.push(o.id) }, Date.parse('2026-11-02T10:00:00Z'))
  assert.deepEqual([deleted, warned], [['good'], ['bad']])
})

const never = (): Promise<never> => new Promise(() => {})

test('a draft call that never answers is given up on, and the table is still deleted', async () => {
  const built = build(budget(), SOURCES)
  const calls: string[] = []
  const gw = async (_s: string, path: string, opts: GwOptions = {}) => {
    calls.push(opts.method ?? 'GET')
    if (path === '/workflow-dmn/dmn-rule/execute') return never()
    if (opts.method === 'DELETE') return null
    return { id: `dep${calls.length}` }
  }
  await assert.rejects(runDrafts(gw, 's', built.dmns, validateBpmn(built.bpmn, SOURCES), [], silent, { timeoutMs: 20 }), (e: { status?: number; message?: string }) => e.status === 504 && /không trả lời/.test(e.message!))
  assert.deepEqual(calls, ['POST', 'POST', 'DELETE'])
})

test('a draft deployment that never answers is given up on', async () => {
  const built = build(budget(), SOURCES)
  await assert.rejects(runDrafts(never, 's', built.dmns, validateBpmn(built.bpmn, SOURCES), [], silent, { timeoutMs: 20 }), (e: { status?: number }) => e.status === 504)
})

test('a stuck delete does not hold the other one, and the answer still comes', async () => {
  const built = build(budget(), SOURCES)
  assert.equal(Object.keys(built.dmns).length, 2)
  const deleted: Array<string | undefined> = []
  const warned: unknown[] = []
  let n = 0
  const gw = async (_s: string, path: string, opts: GwOptions = {}) => {
    if (opts.method === 'DELETE') { deleted.push(path.split('/').at(-1)); return deleted.length === 1 ? never() : null }
    if (path === '/workflow-dmn/dmn-rule/execute') return { resultVariables: [] }
    return { id: `dep${++n}` }
  }
  await runDrafts(gw, 's', built.dmns, validateBpmn(built.bpmn, SOURCES), [], { ...silent, warn: (o) => warned.push(o.id) }, { timeoutMs: 20 })
  assert.deepEqual([deleted, warned], [['dep1', 'dep2'], ['dep1']])
})

test('cleanup later: a failed listing is retried, logged each time, with a fresh token', async () => {
  let listed = 0
  const tokens: string[] = []
  const warned: unknown[] = []
  const gw = async (svc: string) => {
    tokens.push(svc)
    if (++listed < 3) throw new Error('flowable not up')
    return { data: [] }
  }
  let t = 0
  await cleanupDraftsLater(gw, async () => `t${++t}`, { ...silent, warn: (o) => warned.push(o.attempt) }, { tries: 5, waitMs: 1 })
  assert.deepEqual([tokens, warned], [['t1', 't2', 't3'], [1, 2]])
})

test('cleanup later: stops after its tries and never rejects, whether the listing fails, hangs or the token fails', async () => {
  const warned: number[] = []
  const log = { ...silent, warn: () => warned.push(1) }
  let listed = 0
  await cleanupDraftsLater(async () => { listed++; throw new Error('down') }, async () => 's', log, { tries: 3, waitMs: 1 })
  assert.deepEqual([listed, warned.length], [3, 3])
  await cleanupDraftsLater(never, async () => 's', log, { tries: 2, waitMs: 1, timeoutMs: 10 })
  assert.equal(warned.length, 5)
  await cleanupDraftsLater(async () => ({ data: [] }), async () => { throw new Error('no token') }, log, { tries: 1, waitMs: 1 })
  assert.equal(warned.length, 6)
})

test('draftXml keeps one decision of a file under the draft key', () => {
  const two = `<?xml version="1.0" encoding="UTF-8"?>
<!-- SPDX-License-Identifier: Apache-2.0 -->
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="f" name="f" namespace="https://placetflow.local/dmn">
  <decision id="a_t1" name="A"><decisionTable id="ta" hitPolicy="FIRST"><output id="o" name="x" typeRef="string"/><rule id="r"><outputEntry id="e"><text>"1"</text></outputEntry></rule></decisionTable></decision>
  <decision id="a_t2" name="B"><decisionTable id="tb" hitPolicy="FIRST"><output id="o2" name="y" typeRef="string"/><rule id="r2"><outputEntry id="e2"><text>"2"</text></outputEntry></rule></decisionTable></decision>
</definitions>`
  const key = `nhap_${'a'.repeat(32)}_t2`
  const out = draftXml(two, key, 'a_t2')
  assert.match(out, new RegExp(`<decision id="${key}" name="B">`))
  assert.doesNotMatch(out, /a_t1|name="A"|SPDX/)
  assert.match(draftXml(two, key), /name="A"/)
})

test('cleanup also deletes single-table drafts t1-t9 but not t10 or other suffixes', async () => {
  const hex = 'b'.repeat(32)
  const now = Date.parse('2026-11-02T10:00:00Z')
  const old = '2026-11-02T09:00:00Z'
  const deleted: Array<string | undefined> = []
  const gw = async (_s: string, path: string, opts: GwOptions = {}) => {
    if (opts.method === 'DELETE') { deleted.push(path.split('/').at(-1)); return null }
    return { data: [...['t3', 't10', 'x', 'dieuKien', 'capDuyet'].map((r) => ({ id: r, name: `nhap_${hex}_${r}.dmn`, deploymentTime: old })),
      { id: 'recent', name: `nhap_${hex}_t3.dmn`, deploymentTime: '2026-11-02T09:55:00Z' }] }
  }
  await cleanupDrafts(gw, 's', silent, now)
  assert.deepEqual(deleted, ['t3', 'dieuKien', 'capDuyet'])
})

test('draftXml names a missing decision; CALL_MS is 30 s', async () => {
  const { CALL_MS } = await import('../try.ts')
  assert.equal(CALL_MS, 30000)
  const xml = '<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/"><decision id="a" name="a"/></definitions>'
  assert.throws(() => draftXml(xml, 'nhap_x', 'nope'), /no decision nope/)
})

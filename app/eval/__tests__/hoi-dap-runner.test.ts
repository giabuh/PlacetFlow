// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { truthOf, holdoutRefusal, checkCases } from '../hoi-dap.ts'
import type { HoiDapCase, HoiDapLlm } from '../hoi-dap.ts'

const read = (f: string): HoiDapCase[] => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'))

test('both case files are well formed and disjoint', () => {
  const dev = read('hoi-dap-cases.json')
  const hold = read('hoi-dap-holdout.json')
  assert.deepEqual(checkCases(dev), [])
  assert.deepEqual(checkCases(hold), [])
  assert.ok(dev.length >= 20 && hold.length >= 10)
  const ids = new Set(dev.map((c) => c.id))
  assert.ok(hold.every((c) => !ids.has(c.id) && !dev.some((d) => d.cauHoi === c.cauHoi)))
  assert.deepEqual(checkCases([{ id: 'x', nhom: 'tien', user: 'giamdoc', cauHoi: 'a?' }]), ['x: no dapAn'])
  assert.deepEqual(checkCases([{ id: 'y', nhom: 'tien', user: 'giamdoc', cauHoi: 'a?', dapAn: [{ rpc: 'xoa', p: {}, lay: 'count' }] }]), ['y: unknown rpc xoa'])
  assert.deepEqual(checkCases([{ id: 'z', nhom: 'quyen', user: 'nv', cauHoi: 'a?', dapAn: [{ rpc: 'ekg_hoi_tong_hop', p: {}, lay: 'amount' }] }]), ['z: a permission case needs userDapAn'])
})

test('the truth: each dapAn through the given gateway as the right user; a permission case also as the asker', async () => {
  const calls: Array<[string, string, Record<string, unknown>]> = []
  const rpc = async (user: string, name: string, p: Record<string, unknown>) => { calls.push([user, name, p]); return { count: user === 'giamdoc' ? 9 : 0, amount: 0 } }
  const c = { nhom: 'quyen', user: 'tp.mkt', userDapAn: 'giamdoc', dapAn: [{ rpc: 'ekg_hoi_tong_hop', p: { by: 'unit' }, lay: 'count' }] }
  const t = await truthOf(c, rpc)
  assert.deepEqual(t.expected, [{ kind: 'count', value: 9 }])
  assert.deepEqual(t.own, [{ kind: 'count', value: 0 }])
  assert.deepEqual(calls.map((x) => x[0]), ['giamdoc', 'tp.mkt'])
  assert.deepEqual(await truthOf({ nhom: 'tu-choi' }, rpc), {})
})

test('the holdout refuses without HOIDAP_HOLDOUT=once, without a freeze, or on other code or another model', () => {
  const llm: HoiDapLlm = { provider: 'anthropic', model: 'claude-haiku-5-5', effort: 'low' }
  const freeze = { sourceSha256: 'a', llm }
  assert.match(holdoutRefusal({ env: {}, freeze, sourceSha: 'a', llm })!, /HOIDAP_HOLDOUT=once/)
  assert.match(holdoutRefusal({ env: { HOIDAP_HOLDOUT: 'once' }, freeze: null, sourceSha: 'a', llm })!, /freeze/)
  assert.match(holdoutRefusal({ env: { HOIDAP_HOLDOUT: 'once' }, freeze, sourceSha: 'b', llm })!, /frozen code/)
  assert.match(holdoutRefusal({ env: { HOIDAP_HOLDOUT: 'once' }, freeze, sourceSha: 'a', llm: { ...llm, model: 'x' } })!, /model/)
  assert.equal(holdoutRefusal({ env: { HOIDAP_HOLDOUT: 'once' }, freeze, sourceSha: 'a', llm }), null)
})

test('a talk case carries the previous turn as { cau, traLoi }; asking-back cases need no dapAn', () => {
  const dapAn = [{ rpc: 'ekg_hoi_tong_hop', p: {}, lay: 'count' }]
  const base = { id: 't', nhom: 'hoi-thoai', user: 'giamdoc', cauHoi: 'Còn năm 2025?', dapAn }
  assert.deepEqual(checkCases([{ ...base, truoc: { cau: 'a?', traLoi: 'b' } }]), [])
  assert.equal(checkCases([{ ...base, truoc: 'a?' }]).length, 1)
  assert.equal(checkCases([{ ...base, truoc: { cau: 'a?' } }]).length, 1)
  assert.deepEqual(checkCases([{ id: 'h', nhom: 'hoi-lai', user: 'giamdoc', cauHoi: 'Ngân sách còn bao nhiêu?' }]), [])
})

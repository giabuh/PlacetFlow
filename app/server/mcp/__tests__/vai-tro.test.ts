// SPDX-License-Identifier: Apache-2.0
// tools/list is filtered by the person's roles; a hidden tool cannot be called.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { harness, tool } from './helper.ts'
import { AUD, sees } from '../vai-tro.ts'
import { allTools } from '../tools/index.ts'

const stubs = [
  tool({ name: 'hom_nay' }),
  tool({ name: 'suc_khoe_he_thong', for: [AUD.QTHT] }),
  tool({ name: 'ban_tin_rui_ro', for: [AUD.BGD, AUD.TRUONG] }),
  tool({ name: 'chuan_bi_nhac_duyet', for: [AUD.TRUONG] }),
  tool({ name: 'mo_ta_quy_trinh', for: [AUD.QTQT] }),
  tool({ name: 'chuan_bi_to_chuc', for: [AUD.QTHT] }),
]
const listed = async (t: TestContext, roles: string[], o: Parameters<typeof harness>[1] = {}) => {
  const h = await harness(t, { tools: stubs, user: { roles }, ...o })
  return { h, names: (await h.rpc('tools/list')).json.result.tools.map((x) => x.name) }
}

test('each persona sees only the tools for its roles', async (t) => {
  const cases = [
    [['nhan-vien'], ['hom_nay'], ['suc_khoe_he_thong', 'ban_tin_rui_ro']],
    [['ban-giam-doc'], ['hom_nay', 'ban_tin_rui_ro'], ['chuan_bi_nhac_duyet']],
    [['truong-ke-toan'], ['ban_tin_rui_ro', 'chuan_bi_nhac_duyet'], ['mo_ta_quy_trinh']],
    [['quan-tri-quy-trinh'], ['mo_ta_quy_trinh'], ['chuan_bi_to_chuc']],
    [['quan-tri-he-thong'], ['chuan_bi_to_chuc', 'suc_khoe_he_thong'], ['mo_ta_quy_trinh']],
  ]
  for (const [roles, yes, no] of cases) {
    const { names } = await listed(t, roles)
    for (const n of yes) assert.ok(names.includes(n), `${roles} sees ${n}`)
    for (const n of no) assert.ok(!names.includes(n), `${roles} must not see ${n}`)
  }
})

test('a hidden tool called by name is refused and injects no route', async (t) => {
  const { h } = await listed(t, ['nhan-vien'])
  const res = await h.call('suc_khoe_he_thong')
  assert.ok(res.json.error || res.json.result?.isError)
  assert.equal(h.seen.filter((s) => s[2].startsWith('/api')).length, 0)
})

test('a failed token exchange lists only anyone-tools and the call reports NO_ACCOUNT', async (t) => {
  const { h, names } = await listed(t, ['quan-tri-quy-trinh'], { tokenFor: async () => { throw new Error('keycloak down') } })
  assert.deepEqual(names, ['hom_nay'])
  const res = await h.call('hom_nay')
  assert.equal(res.json.result.isError, true)
  assert.match(res.json.result.content[0].text, /Chưa xác nhận được tài khoản/)
})

test('every real tool declares who it is for; design tools are for process admins', () => {
  for (const x of allTools) assert.ok(x.for === 'anyone' || (Array.isArray(x.for) && x.for.length), x.name)
  const design = allTools.filter((x) => ['danh_muc_thiet_ke', 'soan_quy_trinh', 'chay_thu_quy_trinh'].includes(x.name))
  assert.equal(design.length, 3)
  for (const x of design) assert.deepEqual(x.for, [AUD.QTQT])
  assert.equal(sees(design[0], ['nhan-vien']), false)
})

test('real-name personas', async (t) => {
  const cases = [
    [['truong-ke-toan'], ['ban_tin_rui_ro', 'chuan_bi_nhac_duyet', 'hom_nay'], ['chuan_bi_cau_hinh', 'suc_khoe_he_thong', 'mo_ta_quy_trinh']],
    [['nhan-vien'], ['hom_nay', 'xac_nhan', 'chuan_bi_lien_thong'], ['ban_tin_rui_ro', 'chuan_bi_cau_hinh', 'chuan_bi_to_chuc', 'mo_ta_quy_trinh']],
    [['ban-giam-doc'], ['chuan_bi_cau_hinh', 'chuan_bi_xu_ly_ban_tin', 'quy_che'], ['chuan_bi_to_chuc', 'chuan_bi_plugin', 'mo_ta_quy_trinh']],
    [['quan-tri-quy-trinh'], ['mo_ta_quy_trinh', 'chuan_bi_quy_trinh', 'chuan_bi_quy_che'], ['chuan_bi_cau_hinh', 'chuan_bi_to_chuc', 'suc_khoe_he_thong']],
    [['quan-tri-he-thong'], ['suc_khoe_he_thong', 'chuan_bi_to_chuc', 'chuan_bi_plugin'], ['chuan_bi_cau_hinh', 'mo_ta_quy_trinh', 'chuan_bi_quy_che']],
  ]
  for (const [roles, yes, no] of cases) {
    const h = await harness(t, { tools: allTools, user: { roles } })
    const names = (await h.rpc('tools/list')).json.result.tools.map((x) => x.name)
    for (const n of yes) assert.ok(names.includes(n), `${roles} sees ${n}`)
    for (const n of no) assert.ok(!names.includes(n), `${roles} must not see ${n}`)
  }
})

test('unit heads come from the units table when it can be read, any role code', () => {
  const t = { for: [AUD.TRUONG] }
  assert.ok(sees(t, ['tp-mkt'], new Set(['tp-mkt'])))
  assert.ok(!sees(t, ['truong-kt'], new Set(['tp-mkt'])))
  assert.ok(sees(t, ['truong-kt']))   // fallback when the table cannot be read
})

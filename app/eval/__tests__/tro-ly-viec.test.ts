// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runCases, scoreRow, summarize } from '../tro-ly-viec.ts'
import type { LlmChatFn } from '../../server/tro-ly/types.ts'

const CASES = [
  { id: 'a', cau: 'duyệt giúp các hồ sơ hợp lệ dưới 5tr', trang: 'hop-viec', viec: 'duyet-nhanh', slots: { tien: { duoi: 5e6 } } },
  { id: 'b', cau: 'ngân sách còn bao nhiêu?', trang: 'hop-viec', viec: 'hoi-dap' },
  { id: 'c', cau: 'sắp xếp giúp tôi việc theo mức gấp', trang: 'hop-viec', viec: 'xep-viec' },
]

test('code alone: an unclear sentence stays unclear and scores wrong; slots are scored only when the action is right', async () => {
  const rows = await runCases(CASES)
  assert.deepEqual(rows.map((r) => [r.id, r.viec, r.viecDung, r.slotDung]), [['a', 'duyet-nhanh', true, true], ['b', 'hoi-dap', true, null], ['c', 'khong-ro', false, null]])
  assert.deepEqual(summarize(rows), { cases: 3, viecDung: 2, slotCases: 1, slotDung: 1 })
  assert.equal(scoreRow(CASES[0], { viec: 'xep-viec' }).slotDung, false)
  assert.equal(scoreRow(CASES[0], { viec: 'duyet-nhanh', tien: { duoi: 4e6 } }).slotDung, false)
})

test('the model is asked only for what code cannot tell', async () => {
  const asked: string[] = []
  const model: LlmChatFn = async (messages) => {
    asked.push(JSON.parse(messages.at(-1)!.content).cau)
    return { content: '', tool_calls: [{ function: { name: 'chon_viec', arguments: JSON.stringify({ viec: 'xep-viec' }) } }] }
  }
  const rows = await runCases(CASES, { model, log: { warn() {} } })
  assert.deepEqual(asked, ['sắp xếp giúp tôi việc theo mức gấp'])
  assert.equal(summarize(rows).viecDung, 3)
})

test('both case files are well formed and their ids distinct', () => {
  const ids = new Set()
  for (const [file, n] of [['tro-ly-viec-cases.json', 30], ['tro-ly-viec-holdout.json', 15]]) {
    const cases = JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'))
    assert.equal(cases.length, n)
    for (const c of cases) {
      assert.ok(!ids.has(c.id), c.id)
      ids.add(c.id)
      assert.ok(['hop-viec', 'ho-so', 'tong-quan'].includes(c.trang), c.id)
      assert.ok(['duyet-nhanh', 'soan-y-kien', 'xep-viec', 'nhac', 'giao-tam', 'hoi-dap', 'khong-ro'].includes(c.viec), c.id)
    }
  }
})

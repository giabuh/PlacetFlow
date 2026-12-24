// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { impact } from '../../../../dev/fixtures.ts'

const budget = { name: 'dm', source: 'Định mức còn lại', department: 'Tài chính', found: true, fields: [{ label: 'Còn lại', value: '90.000.000' }] }
const mount = (over: object = {}) => mountSfc('features/requests/CaseEvidence.vue', { linked: [budget], similar: null, revisions: [], impact: impact('task-tp2'), rest: [], noun: 'đề nghị', ...over })

test('the stored figures say of when they are, so that they do not contradict the budget of now', async () => {
  assert.match((await mount()).text, /Dữ liệu đối chiếu\s*Số liệu lúc hệ thống kiểm tra đề nghị này, chưa gồm các khoản duyệt sau đó\./)
  assert.match((await mount({ impact: null })).text, /lúc hệ thống kiểm tra đề nghị này, từ đó có thể đã thay đổi\./)
  assert.equal((await mount({ linked: [{ ...budget, found: false, fields: [] }] })).el('so-lieu-luc'), null, 'nothing was found: there are no figures')
})

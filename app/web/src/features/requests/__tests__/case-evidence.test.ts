// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { impact, taskDetail } from '../../../../dev/fixtures.ts'

const budget = { name: 'dm', source: 'Định mức còn lại', department: 'Tài chính', found: true, fields: [{ label: 'Còn lại', value: '90.000.000' }] }
const mount = (over: object = {}) => mountSfc('features/requests/CaseEvidence.vue', { linked: [budget], similar: null, revisions: [], impact: impact('task-tp2'), rest: [], noun: 'đề nghị', ...over })

test('the stored figures say of when they are, so that they do not contradict the budget of now', async () => {
  assert.match((await mount()).text, /Dữ liệu đối chiếu\s*Số liệu lúc hệ thống kiểm tra đề nghị này, chưa gồm các khoản duyệt sau đó\./)
  assert.match((await mount({ impact: null })).text, /lúc hệ thống kiểm tra đề nghị này, từ đó có thể đã thay đổi\./)
  assert.equal((await mount({ linked: [{ ...budget, found: false, fields: [] }] })).el('so-lieu-luc'), null, 'nothing was found: there are no figures')
})

const books = (n: number) => ({ unit: 'Phòng Kho vận', registers: Array.from({ length: n }, (_, i) => ({ id: 'so-' + i, name: 'Sổ ' + i })) })
const line = (page: { need: (id: string) => { text: string; children: unknown[] } }) => { const all = (n: { text: string; children: unknown[] }): string => n.text + (n.children as typeof n[]).map(all).join(''); return all(page.need('unit-registers')).replace(/\s+/g, ' ').trim() }
test('the registers of the sender\'s unit stand among the data to check against, also when there is nothing else', async () => {
  const page = await mount({ registers: books(2) })
  assert.equal(line(page), 'Sổ của Phòng Kho vận: Sổ 0, Sổ 1')
  assert.ok(page.find((p) => p.href === '#/so-du-lieu/so-1'))
  const only = await mount({ linked: [], registers: books(8) })
  assert.match(only.text, /Dữ liệu đối chiếu/)
  assert.match(line(only), /Sổ 4, và 3 sổ khác/)
  assert.doesNotMatch((await mount({ linked: [] })).text, /Dữ liệu đối chiếu/)
})

test('a review asks for the registers beside it; without an answer the page stands as before', async () => {
  const open = async (answer: () => unknown, over: object = {}) => {
    const asked: string[] = []
    const page = await mountSfc('features/requests/TaskDetail.vue', { task: { ...taskDetail('task-tp1'), ...over }, impact: impact('task-tp1'), busy: '', callApi: async (path: string) => { asked.push(path); if (path.endsWith('/registers')) return answer(); return {} } } as Parameters<typeof mountSfc>[1])
    for (let i = 0; i < 4; i++) await page.settle()
    return { page, asked }
  }
  const found = await open(() => books(1))
  assert.deepEqual(found.asked.filter((x) => x.endsWith('/registers')), ['/tasks/task-tp1/registers'])
  assert.equal(line(found.page), 'Sổ của Phòng Kho vận: Sổ 0')
  assert.equal((await open(() => { throw new Error('mất mạng') })).page.el('unit-registers'), null)
  assert.deepEqual((await open(() => books(1), { ownRequest: true })).asked.filter((x) => x.endsWith('/registers')), [], 'nothing to judge')
})

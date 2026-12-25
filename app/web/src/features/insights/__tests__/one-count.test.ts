// SPDX-License-Identifier: Apache-2.0
// One number for what waits for a person: the same two cases, one of their own and one register row that is due, read through the counter of
// every page that shows them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { overview, tasks } from '../../../../dev/fixtures.ts'
import { lineageOf, summarize } from '../../../../../server/insights/overview.ts'
import type { OverviewInput } from '../../../../../server/insights/types.ts'
import { NAVIGATE, REFRESH, RELOAD, ROUTE, RUN } from '../../../core/run.ts'
import { waitingCount } from '../../requests/inbox.ts'

const row = (id: string, days: number, ownRequest = false) => ({ ...tasks('tp')[0]!, id, title: 'Đơn ' + id, createTime: new Date(Date.now() - days * 864e5).toISOString(), overdue: days >= 3, ownRequest })
const ROWS = [row('a', 4), row('b', 1), row('cua-toi', 5, true)]
const DUES = [{ book: 'b1', name: 'Thiết bị', item: 'i1', code: 'TB-01', label: 'Máy in', due: '2026-12-01', recipient: 'tp-hcth' }]
const list = <T,>(value: T[]) => ({ news: null, value, loaded: true, failed: '', load: async () => {}, peek: async () => {} })
const provide = (name: string) => ({ [RUN]: async (_: string, fn: () => unknown) => { await fn() }, [RELOAD]: ref(0), [REFRESH]: async () => {}, [NAVIGATE]: () => {}, [ROUTE]: ref({ name, params: {}, query: {} }) })
const EMPTY = { level: null, items: [], the: [], summary: null, syncedAt: null, syncError: false, daXuLy: [] }

test('home, Việc cần làm, the menu, the overview and the list behind its figure count the same work', async () => {
  const input: OverviewInput = { view: 'reviewer', username: 'tp', days: 30, now: new Date(), processes: [], dues: DUES,
    tasks: ROWS.map((r) => ({ id: r.id, name: r.name, processKey: r.processKey, createTime: r.createTime, review: true, own: r.ownRequest })) }
  const figure = summarize(input).cards.find((c) => c.id === 'waiting')!, behind = lineageOf(input, 'waiting')!.members
  assert.equal(figure.value, 3)
  assert.equal(figure.note, '1 việc quá 3 ngày, 1 dòng quá hạn trong sổ')
  assert.deepEqual(behind.map((m) => m.id).sort(), ['a', 'b', 'i1'])
  assert.deepEqual(behind.filter((m) => m.kind === 'dong').map((m) => [m.title, m.note, m.href]), [['Máy in · TB-01', 'Đến hạn trong sổ Thiết bị', '#/so-du-lieu/b1/dong/i1']])

  assert.equal(waitingCount(ROWS, DUES), 3, 'the menu')

  const inbox = await mountSfc('features/requests/Tasks.vue', { tasks: ROWS, dues: list(DUES), handled: [], callApi: async () => ({}), provide: provide('tasks') })
  await inbox.settle()
  assert.match(inbox.text, /Đang chờ bạn3/)
  assert.deepEqual([...ROWS.map((r) => !!inbox.el('viec-' + r.id)), !!inbox.el('checked-i1')], [true, true, false, true])
  inbox.unmount()

  const home = await mountSfc('features/home/Home.vue', { context: { roles: ['tp-hcth'], reviewer: true }, tasks: list(ROWS), requests: list([]), processes: list([]), apps: list([]), dues: list(DUES), told: list([]) })
  assert.deepEqual([...ROWS.map((r) => !!home.el('need-' + r.id)), !!home.el('checked-i1')], [true, true, false, true])
  home.unmount()

  const page = await mountSfc('features/insights/Overview.vue', { user: { name: 'An' }, tasks: list(ROWS), dues: list(DUES), provide: provide('overview'),
    callApi: async (path: string) => (path === '/ban-tin' ? EMPTY : overview('tp', 30)) })
  await page.settle()
  assert.match(page.text, /3 việc đang chờ bạn, 1 việc quá 3 ngày, 1 dòng quá hạn/)
  assert.match(page.text, /Trong đó có 1 dòng đến hạn trong sổ dữ liệu, trễ nhất \d+ ngày\./)
  assert.match(page.text, /Cần bạn xử lý · 1 mục/, 'the panel counts its rows, and says so')
  page.unmount()
})

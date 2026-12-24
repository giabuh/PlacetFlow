// SPDX-License-Identifier: Apache-2.0
// Figures of the overview and the operations board lead to the lists inside the applications.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { overview } from '../../../../dev/fixtures.ts'
import { NAVIGATE, RELOAD, ROUTE, RUN } from '../../../core/run.ts'
import { apiError } from '../../../core/api-error.ts'

const APPS = [{ key: 'nhap-kho', name: 'Nhập kho', subject: 'Phiếu nhập', manage: true }, { key: 'cap-phat', name: 'Cấp phát', subject: 'Phiếu cấp', manage: false }]
const provide = (query = {}) => ({ [RUN]: (_: string, fn: () => unknown) => fn(), [RELOAD]: ref(0), [NAVIGATE]: () => {}, [ROUTE]: ref({ name: 'operations', params: {}, query }) })

const BOARD = { key: 'nhap-kho', name: 'Nhập kho', limited: false, open: 2, overdue: 0, overdueHours: 72, columns: [
  { id: 'kiem', name: 'Kiểm hàng', kind: 'review', cases: [{ id: 'c1', title: 'Lô 1', hours: 2, overdue: false }, { id: 'c2', title: 'Lô 2', hours: 2, overdue: false }] },
  { id: 'duyet', name: 'Duyệt nhập', kind: 'review', cases: [] }, { id: 'auto', name: 'Hệ thống đang xử lý', kind: 'system', cases: [] }] }
const operations = (key: string, list: unknown = APPS.map(({ key, name }) => ({ key, name }))) => mountSfc('features/insights/Operations.vue', { apps: APPS, provide: provide({ 'quy-trinh': key }),
  callApi: async (path: string) => { if (path !== '/operations') return { ...BOARD, key }; if (list instanceof Error) throw list; return list } })

test('a step of the board opens the cases standing on it; an empty step and an application one does not manage stay plain', async () => {
  const page = await operations('nhap-kho')
  assert.equal(page.need('so-buoc-kiem').props.href, '#/ung-dung/nhap-kho?buoc=kiem')
  assert.equal(page.need('so-dang-mo').props.href, '#/ung-dung/nhap-kho?buoc=dang-mo')
  assert.equal(page.el('so-buoc-duyet'), null)
  assert.match(page.text, /2 phiếu nhập đang mở/)
  const other = await operations('cap-phat')
  assert.equal(other.el('so-buoc-kiem'), null)
  assert.equal(other.el('so-dang-mo'), null)
  assert.match(other.text, /2 phiếu cấp đang mở/)
})

test('someone who follows no application is told what the board is for; a failure stays an error', async () => {
  for (const none of [[], apiError(403, { message: 'Không có quyền' })]) assert.match((await operations('', none)).text, /Bạn chưa theo dõi ứng dụng nào/)
  const down = await operations('', apiError(502, { message: 'Nền tảng từ chối yêu cầu' }))
  assert.doesNotMatch(down.text, /chưa theo dõi/)
  assert.match(down.text, /Nền tảng từ chối yêu cầu/)
})

test('the overview opens the running cases of an application in its list, and shows the list beside the page where the application would show fewer', async () => {
  const asked: string[] = []
  const table = APPS.map(({ key, name }) => ({ key, name, running: 4, overdue: 0, completed: 5, approved: 0, rejected: 1, approvalRate: null, avgHours: 1, aiWarnRate: 0 }))
  const page = await mountSfc('features/insights/Overview.vue', { apps: APPS, user: { name: 'An' }, provide: provide(),
    callApi: async (path: string) => { asked.push(path); return path === '/ban-tin' ? { the: [], syncedAt: null, daXuLy: [] } : path.includes('nguon-goc')
      ? { label: 'Hoàn thành', value: 5, unit: 'count', rule: 'Đếm.', sources: [], items: [], more: 0, computedAt: '2026-12-01T00:00:00Z' } : { ...overview('lead', 30), table } } })
  assert.ok(page.find((p) => p.href === '#/ung-dung/nhap-kho?buoc=dang-mo'))
  assert.equal(page.find((p) => p.href === '#/ung-dung/cap-phat?buoc=dang-mo'), null)
  assert.equal(page.need('quy-trinh-cap-phat').props.href, '#/ung-dung/cap-phat')
  const press = async (label: string) => { (page.find((p) => p['aria-label'] === label)!.props.onClick as () => void)(); await page.settle() }
  await press('Đang chạy, Cấp phát: 4, mở danh sách')
  assert.ok(asked.some((p) => p.includes('so=process.running') && p.includes('quyTrinh=cap-phat')))
  // Results are counted in the period, the list holds them all: the sheet lists the period and links to the longer list.
  assert.equal(page.el('nguon-danh-sach'), null)
  await press('Hoàn thành, Nhập kho: 5, mở danh sách')
  assert.equal(page.need('nguon-danh-sach').props.href, '#/ung-dung/nhap-kho?buoc=approved')
})

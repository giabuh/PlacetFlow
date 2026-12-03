// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { docViecCho } from '../viec-cho.ts'

const NOW = Date.parse('2026-11-10T08:00:00Z')
const day = (n: number) => new Date(NOW - n * 864e5).toISOString()
const TASKS = [
  { id: 'a', title: 'Mua máy in', process: 'Đề nghị mua sắm', name: 'Trưởng phòng duyệt', createTime: day(1), aiVerdict: 'hop-le', impactLevel: 'thap', review: true },
  { id: 'b', title: 'Tạm ứng sửa mái che', process: 'Đề nghị tạm ứng', name: 'Trưởng phòng duyệt', createTime: day(5), aiVerdict: 'can-luu-y', impactLevel: 'trung-binh', review: true },
  { id: 'c', title: 'Quảng cáo Tết', process: 'Đề nghị mua sắm', name: 'Trưởng phòng duyệt', createTime: day(2), aiVerdict: 'hop-le', impactLevel: 'cao', review: true },
]
const IMPACT: Record<string, { budget: { amount: number; remaining: number } }> = { a: { budget: { amount: 2e6, remaining: 50e6 } }, b: { budget: { amount: 5.2e6, remaining: 52_943_000 } }, c: { budget: { amount: 80e6, remaining: -12e6 } } }
const get = async (p: string) => (p === '/api/tasks' ? TASKS : p.endsWith('/impact?gon=1') ? IMPACT[p.split('/')[3]] ?? null : null)

test('the waiting tasks: a summary, an order computed by code, and one fact per task linking to it', async () => {
  const r = await docViecCho(get, { now: () => NOW })
  const by = Object.fromEntries(r!.facts.map((f) => [f.id, f]))
  assert.deepEqual(by['viec-cho:tong'].chiTiet, ['Số việc: 3', 'Chờ quá 3 ngày: 1', 'AI đánh giá Hợp lệ: 2', 'Tác động Cao: 1'])
  assert.deepEqual(by['viec-cho:thu-tu'].chiTiet, [
    '1. Quảng cáo Tết: xem kỹ, vượt ngân sách 12.000.000 đ',
    '2. Tạm ứng sửa mái che: đã chờ 5 ngày',
    '3. Mua máy in: AI đánh giá Hợp lệ, tác động Thấp, duyệt nhanh được'])
  assert.equal(by['Task:b'].href, '#/viec/b')
  assert.ok(by['Task:b'].chiTiet.includes('Còn lại sau khi duyệt: 52.943.000 đ'))
  assert.ok(by['Task:c'].chiTiet.includes('Vượt ngân sách: 12.000.000 đ'))
  assert.equal(by['Task:b'].cho, undefined)
  assert.deepEqual(r!.viec.map((v) => v.id), ['c', 'b', 'a'])
  assert.equal((await docViecCho(get, { now: () => NOW, cho: true }))!.facts.find((f) => f.id === 'Task:b')!.cho, 'viec-b')
  assert.deepEqual(r!.thuTu, [
    { id: 'c', title: 'Quảng cáo Tết', lyDo: 'xem kỹ, vượt ngân sách 12.000.000 đ', nhom: 'xem-ky' },
    { id: 'b', title: 'Tạm ứng sửa mái che', lyDo: 'đã chờ 5 ngày', nhom: 'cho-lau' },
    { id: 'a', title: 'Mua máy in', lyDo: 'AI đánh giá Hợp lệ, tác động Thấp, duyệt nhanh được', nhom: 'nhanh' }])
})

test('no task list is null; a task whose impact fails keeps its other lines', async () => {
  assert.equal(await docViecCho(async () => null, { now: () => NOW }), null)
  const r = await docViecCho(async (p) => (p === '/api/tasks' ? TASKS : null), { now: () => NOW })
  assert.equal(r!.facts.find((f) => f.id === 'Task:c')!.chiTiet.some((l) => l.startsWith('Vượt')), false)
})

test('non-review supplement step is never classified as quick-approvable and skips impact/detail fetches', async () => {
  const reads: string[] = []
  const list = [
    { id: 's', title: 'Tạm ứng đào tạo', process: 'Đề nghị tạm ứng', name: 'Bổ sung đề nghị tạm ứng', createTime: day(1), aiVerdict: 'hop-le', impactLevel: null, review: false },
    { id: 'u', title: 'Hồ sơ chưa rõ bước', process: 'Đề nghị tạm ứng', name: 'Bước lạ', createTime: day(1), aiVerdict: 'hop-le', impactLevel: null, review: null },
  ]
  const r = await docViecCho(async (p) => { reads.push(p); return p === '/api/tasks' ? list : null }, { now: () => NOW })
  assert.ok(r!.thuTu.every((x) => x.nhom !== 'nhanh'))
  assert.ok(r!.facts.find((f) => f.id === 'Task:s')!.chiTiet.includes('Bước duyệt: Không'))
  assert.ok(r!.facts.find((f) => f.id === 'Task:u')!.chiTiet.includes('Bước duyệt: Chưa xác nhận'))
  assert.equal(reads.includes('/api/tasks/s'), false)
  assert.equal(reads.includes('/api/tasks/s/impact?gon=1'), false)
})

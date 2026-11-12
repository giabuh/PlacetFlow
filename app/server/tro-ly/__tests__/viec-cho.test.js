// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { docViecCho } from '../viec-cho.js'

const NOW = Date.parse('2026-11-10T08:00:00Z')
const day = (n) => new Date(NOW - n * 864e5).toISOString()
const TASKS = [
  { id: 'a', title: 'Mua máy in', process: 'Đề nghị mua sắm', name: 'Trưởng phòng duyệt', createTime: day(1), aiVerdict: 'hop-le', impactLevel: 'thap' },
  { id: 'b', title: 'Tạm ứng sửa mái che', process: 'Đề nghị tạm ứng', name: 'Trưởng phòng duyệt', createTime: day(5), aiVerdict: 'can-luu-y', impactLevel: 'trung-binh' },
  { id: 'c', title: 'Quảng cáo Tết', process: 'Đề nghị mua sắm', name: 'Trưởng phòng duyệt', createTime: day(2), aiVerdict: 'hop-le', impactLevel: 'cao' },
]
const IMPACT = { a: { budget: { amount: 2e6, remaining: 50e6 } }, b: { budget: { amount: 5.2e6, remaining: 52_943_000 } }, c: { budget: { amount: 80e6, remaining: -12e6 } } }
const get = async (p) => (p === '/api/tasks' ? TASKS : p.endsWith('/impact?gon=1') ? IMPACT[p.split('/')[3]] ?? null : null)

test('the waiting tasks: a summary, an order computed by code, and one fact per task linking to it', async () => {
  const r = await docViecCho(get, { now: () => NOW })
  const by = Object.fromEntries(r.facts.map((f) => [f.id, f]))
  assert.deepEqual(by['viec-cho:tong'].chiTiet, ['Số việc: 3', 'Chờ quá 3 ngày: 1', 'AI đánh giá Hợp lệ: 2', 'Tác động Cao: 1'])
  assert.deepEqual(by['viec-cho:thu-tu'].chiTiet, [
    '1. Quảng cáo Tết: xem kỹ, vượt ngân sách 12.000.000 đ',
    '2. Tạm ứng sửa mái che: đã chờ 5 ngày',
    '3. Mua máy in: AI đánh giá Hợp lệ, tác động Thấp, duyệt nhanh được'])
  assert.equal(by['Task:b'].href, '#/viec/b')
  assert.ok(by['Task:b'].chiTiet.includes('Còn lại sau khi duyệt: 52.943.000 đ'))
  assert.ok(by['Task:c'].chiTiet.includes('Vượt ngân sách: 12.000.000 đ'))
  assert.equal(by['Task:b'].cho, undefined)
  assert.deepEqual(r.viec.map((v) => v.id), ['c', 'b', 'a'])
  assert.equal((await docViecCho(get, { now: () => NOW, cho: true })).facts.find((f) => f.id === 'Task:b').cho, 'viec-b')
  assert.deepEqual(r.thuTu, [
    { id: 'c', title: 'Quảng cáo Tết', lyDo: 'xem kỹ, vượt ngân sách 12.000.000 đ', nhom: 'xem-ky' },
    { id: 'b', title: 'Tạm ứng sửa mái che', lyDo: 'đã chờ 5 ngày', nhom: 'cho-lau' },
    { id: 'a', title: 'Mua máy in', lyDo: 'AI đánh giá Hợp lệ, tác động Thấp, duyệt nhanh được', nhom: 'nhanh' }])
})

test('no task list is null; a task whose impact fails keeps its other lines', async () => {
  assert.equal(await docViecCho(async () => null, { now: () => NOW }), null)
  const r = await docViecCho(async (p) => (p === '/api/tasks' ? TASKS : null), { now: () => NOW })
  assert.equal(r.facts.find((f) => f.id === 'Task:c').chiTiet.some((l) => l.startsWith('Vượt')), false)
})

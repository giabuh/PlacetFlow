// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summary, pathSummary, changeBadge, linkBadge, stepDetail } from '../thay-doi.ts'

const RESULT = {
  buoc: [{ id: 'a', trangThai: 'giu' }, { id: 'b', trangThai: 'doi' }, { id: 'c', trangThai: 'them' }],
  luat: [{ key: 't', dong: [{ trangThai: 'doi' }, { trangThai: 'them' }] }],
  quyChe: { lienKet: [{ sau: 'ok' }, { sau: 'xem-lai' }], chuaCoDieu: [{}] },
  dangChay: { tong: 3, taiBuocDoi: 1 }, thayDoiKhac: null,
}

test('badges: every state of a change and of a link has a word and a tone', () => {
  assert.deepEqual(['them', 'bo', 'doi', 'doi-cho', 'giu'].map(changeBadge), [
    { text: 'Mới', tone: 'good' }, { text: 'Bỏ', tone: 'bad' }, { text: 'Đổi', tone: 'wait' }, { text: 'Dời chỗ', tone: 'wait' }, { text: 'Giữ', tone: 'neutral' }])
  assert.deepEqual(['ok', 'xem-lai', 'mat'].map(linkBadge), [
    { text: 'Khớp', tone: 'good' }, { text: 'Cần xem lại', tone: 'wait' }, { text: 'Mất chỗ thực thi', tone: 'bad' }])
  assert.deepEqual(changeBadge('lạ'), { text: 'lạ', tone: 'neutral' })
})

test('summary counts the changes, the clauses to look at and the open requests', () => {
  const s = summary(RESULT)
  assert.match(s, /2 bước/)
  assert.match(s, /2 quy tắc/)
  assert.match(s, /2 điều trong quy chế/)
  assert.match(s, /3 hồ sơ đang xử lý/)
  assert.match(s, /1 đang chờ ở bước đổi/)
})

test('summary: nothing changed, and other changes it does not list', () => {
  const none = { buoc: [{ trangThai: 'giu' }], luat: [], quyChe: { lienKet: [], chuaCoDieu: [] }, dangChay: { tong: 0, taiBuocDoi: 0 }, thayDoiKhac: false }
  assert.match(summary(none), /Không có bước hay quy tắc nào thay đổi/)
  assert.match(summary({ ...none, thayDoiKhac: true }), /thay đổi khác/)
  assert.equal(summary(null), '')
})

test('pathSummary', () => {
  const p = { soHoSo: 5, soXong: 2, dangMo: 1, daRut: 1, daHuy: 1, canh: [{ thietKe: true }, { thietKe: false }, { thietKe: false }], chuaDi: [{}], lapLai: [{}] }
  const s = pathSummary(p)
  assert.match(s, /5 hồ sơ: 2 đã xong, 1 đang xử lý, 1 đã rút lại, 1 đã hủy;/)
  assert.match(pathSummary({ ...p, soHoSo: 2, dangMo: 0, daRut: 0, daHuy: 0 }), /2 hồ sơ: 2 đã xong;/)
  assert.match(s, /2 đường đi khác với quy trình/)
  assert.match(s, /1 đường của quy trình chưa ai đi/)
  assert.match(pathSummary({ ...p, soHoSo: 0, canh: [], chuaDi: [], lapLai: [] }), /Chưa có hồ sơ nào/)
})

test('stepDetail lists what differs, names not codes', () => {
  const row = {
    id: 'b', trangThai: 'doi', doi: ['ten' as const, 'nhom' as const, 'tiepTheo' as const], ten: 'B2',
    truoc: { ten: 'B', nhom: [{ ma: 'x', ten: 'Nhóm X' }], tiepTheo: [{ id: 'c', ten: 'C' }] },
    sau: { ten: 'B2', nhom: [{ ma: 'y', ten: 'Nhóm Y' }, { ma: 'z', ten: 'Nhóm Z' }], tiepTheo: [] },
  }
  assert.equal(stepDetail(row), 'Tên: B → B2; Người duyệt: Nhóm X → Nhóm Y, Nhóm Z; Bước kế tiếp: C → —')
  assert.equal(stepDetail({ trangThai: 'them', sau: { ten: 'N', nhom: [{ ma: 'y', ten: 'Nhóm Y' }], tiepTheo: [{ id: 'c', ten: 'C' }] }, truoc: null }), 'Người duyệt: Nhóm Y; Bước kế tiếp: C')
  assert.equal(stepDetail({ trangThai: 'giu' }), '')
})

declare function draftKey(username: string, key: string, kind: string): string
const store = (value: unknown) => ({ getItem: (k: string) => (k === draftKey('qt', 'mua-sam', 'canvas') ? value : null) })
const GRAPH = { format: 'placetflow-canvas/1', nodes: [] }

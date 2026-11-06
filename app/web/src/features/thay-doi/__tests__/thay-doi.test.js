// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summary, pathSummary, changeBadge, linkBadge, draftOf, stepDetail, reloadQuery } from '../thay-doi.js'
import { draftKey } from '../../canvas/model/session.js'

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
  assert.match(s, /2 dòng luật/)
  assert.match(s, /2 điều trong quy chế/)
  assert.match(s, /3 hồ sơ đang chạy/)
  assert.match(s, /1 đang chờ ở bước đổi/)
})

test('summary: nothing changed, and other changes it does not list', () => {
  const none = { buoc: [{ trangThai: 'giu' }], luat: [], quyChe: { lienKet: [], chuaCoDieu: [] }, dangChay: { tong: 0, taiBuocDoi: 0 }, thayDoiKhac: false }
  assert.match(summary(none), /Không có bước hay dòng luật nào thay đổi/)
  assert.match(summary({ ...none, thayDoiKhac: true }), /thay đổi khác/)
  assert.equal(summary(null), '')
})

test('pathSummary', () => {
  const p = { soHoSo: 5, soXong: 3, canh: [{ thietKe: true }, { thietKe: false }, { thietKe: false }], chuaDi: [{}], lapLai: [{}] }
  const s = pathSummary(p)
  assert.match(s, /5 hồ sơ, 3 đã xong/)
  assert.match(s, /2 lối đi ngoài thiết kế/)
  assert.match(s, /1 lối thiết kế chưa ai đi/)
  assert.match(pathSummary({ ...p, soHoSo: 0, canh: [], chuaDi: [], lapLai: [] }), /Chưa có hồ sơ nào/)
})

test('stepDetail lists what differs, names not codes', () => {
  const row = {
    id: 'b', trangThai: 'doi', doi: ['ten', 'nhom', 'tiepTheo'], ten: 'B2',
    truoc: { ten: 'B', nhom: [{ ma: 'x', ten: 'Nhóm X' }], tiepTheo: [{ id: 'c', ten: 'C' }] },
    sau: { ten: 'B2', nhom: [{ ma: 'y', ten: 'Nhóm Y' }, { ma: 'z', ten: 'Nhóm Z' }], tiepTheo: [] },
  }
  assert.equal(stepDetail(row), 'Tên: B → B2; Người duyệt: Nhóm X → Nhóm Y, Nhóm Z; Bước kế tiếp: C → —')
  assert.equal(stepDetail({ trangThai: 'them', sau: { ten: 'N', nhom: [{ ma: 'y', ten: 'Nhóm Y' }], tiepTheo: [{ id: 'c', ten: 'C' }] }, truoc: null }), 'Người duyệt: Nhóm Y; Bước kế tiếp: C')
  assert.equal(stepDetail({ trangThai: 'giu' }), '')
})

const store = (value) => ({ getItem: (k) => (k === draftKey('qt', 'mua-sam', 'canvas') ? value : null) })
const GRAPH = { format: 'dxos-canvas/1', nodes: [] }

test('draftOf reads the canvas draft of this user and process only when it is whole', () => {
  assert.deepEqual(draftOf(store(JSON.stringify({ graph: GRAPH, baseVersion: 2 })), 'qt', 'mua-sam'), { graph: GRAPH, baseVersion: 2 })
  assert.equal(draftOf(store(null), 'qt', 'mua-sam'), null)
  assert.equal(draftOf(store('{not json'), 'qt', 'mua-sam'), null)
  assert.equal(draftOf(store(JSON.stringify({ graph: { format: 'x' }, baseVersion: 2 })), 'qt', 'mua-sam'), null)
  assert.equal(draftOf(store(JSON.stringify({ graph: GRAPH, baseVersion: '2' })), 'qt', 'mua-sam'), null)
  assert.equal(draftOf(store(JSON.stringify({ graph: GRAPH, baseVersion: 1.5 })), 'qt', 'mua-sam'), null)
  assert.equal(draftOf(store(JSON.stringify(null)), 'qt', 'mua-sam'), null)
  assert.equal(draftOf(store(JSON.stringify({ graph: GRAPH, baseVersion: 2 })), 'qt', 'tam-ung'), null)
  assert.equal(draftOf(null, 'qt', 'mua-sam'), null)
  assert.equal(draftOf({ getItem: () => { throw new Error('blocked') } }, 'qt', 'mua-sam'), null)
})

test('reloadQuery: a comparison repeats; a draft query reads the new draft, or falls back to the comparison submit uses', () => {
  const cmp = { key: 'mua-sam', mode: 'phien-ban', tu: '1', den: '2' }
  assert.equal(reloadQuery(cmp, { graph: {}, baseVersion: 1 }, null), cmp)
  const old = { key: 'mua-sam', mode: 'nhap', body: { baseVersion: 1 } }
  const fresh = { graph: {}, baseVersion: 2 }
  assert.deepEqual(reloadQuery(old, fresh, null), { key: 'mua-sam', mode: 'nhap', body: fresh })
  const p = { phienBan: 3, phienBanCu: [2, 1] }
  assert.deepEqual(reloadQuery(old, null, p), { key: 'mua-sam', mode: 'phien-ban', tu: '2', den: '3' })
  assert.equal(reloadQuery(old, null, { phienBan: 1, phienBanCu: [] }), null)
  assert.equal(reloadQuery(old, null, undefined), null)
})

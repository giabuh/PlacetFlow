// SPDX-License-Identifier: Apache-2.0
// The card of a prepared action: nothing is called before the press; the press calls what the card names; the outcome is said.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mjs'
import { NAVIGATE, REFRESH } from '../../../core/run.js'
import { dien, sapXep } from '../lam-giup.js'

const troLy = { viec: 'duyet-nhanh', cau: 'duyệt giúp các hồ sơ hợp lệ' }
const DUYET = { viec: 'duyet-nhanh', tieuDe: 'Duyệt nhanh 2 hồ sơ hợp lệ', troLy, tong: 6.5e6,
  muc: [{ id: 'a', dong: 'Mua mực in · nv.mkt · 2.000.000 đ', lyDo: 'Hợp lệ, tác động Thấp', chon: true, href: '#/viec/a', soTien: 2e6 },
    { id: 'f', dong: 'Tạm ứng · nv.kd · 4.500.000 đ', lyDo: 'Hợp lệ, tác động Trung bình', chon: true, href: '#/viec/f', soTien: 4.5e6 }],
  boQua: [{ id: 'c', dong: 'Quảng cáo Tết · 3.000.000 đ', lyDo: 'Tác động Cao, hãy xem riêng' }],
  xacNhan: { nhan: 'Duyệt 2 hồ sơ (tổng 6.500.000 đ)', cach: 'mot-lan', url: '/api/tasks/batch', truongId: 'ids', body: { values: { decision: 'duyet' } } } }

function setup(h, extra = {}) {
  const calls = []
  const done = []
  const went = []
  const callApi = async (path, opts) => { calls.push({ path, body: opts.body }); return extra.reply ?? { done: ['f'], skipped: [] } }
  return { calls, done, went, mount: () => mountSfc('features/tro-ly/TheLamGiup.vue', { h, callApi, onXong: (k) => done.push(k), ...extra.props,
    provide: { [NAVIGATE]: (...a) => went.push(a), [REFRESH]: async () => {} } }) }
}

test('a quick approval: rows with why, the left-out ones, nothing called before the press, the unticked row left out', async () => {
  const s = setup(DUYET)
  const page = await s.mount()
  assert.match(page.text, /Mua mực in/)
  assert.match(page.text, /Để lại 1 hồ sơ/)
  assert.match(page.text, /Duyệt 2 hồ sơ \(tổng 6\.500\.000 đ\)/)
  assert.deepEqual(s.calls, [])
  await page.change('chon-a', false)
  assert.match(page.text, /Duyệt 1 hồ sơ \(tổng 4\.500\.000 đ\)/)
  await page.click('xac-nhan-lam-giup')
  assert.deepEqual(s.calls, [{ path: '/tasks/batch', body: { values: { decision: 'duyet' }, ids: ['f'], troLy } }])
  assert.deepEqual(s.done, [{ text: 'Đã duyệt 1 hồ sơ.' }])
})

test('a done card shows its outcome and no button', async () => {
  const page = await setup(DUYET, { props: { ketQua: { text: 'Đã duyệt 2 hồ sơ.' } } }).mount()
  assert.match(page.text, /✓ Đã duyệt 2 hồ sơ\./)
  assert.equal(page.el('xac-nhan-lam-giup'), null)
})

test('a return fills the open task, or goes to it first; nothing is sent', async () => {
  const h = { viec: 'soan-y-kien', tieuDe: 'Soạn sẵn yêu cầu bổ sung', troLy: { viec: 'soan-y-kien', cau: 'trả lại, thiếu báo giá' },
    muc: [{ id: 't9', dong: 'Yêu cầu bổ sung', lyDo: 'Đề nghị bổ sung báo giá.', chon: true }], boQua: [],
    xacNhan: { nhan: 'Điền vào ô quyết định', cach: 'dien', dien: { decision: 'bo-sung', comment: 'Đề nghị bổ sung báo giá.' } } }
  const here = setup(h, { props: { trang: { loai: 'ho-so', id: 't9' } } })
  await (await here.mount()).click('xac-nhan-lam-giup')
  assert.deepEqual({ ...dien.value, at: 0 }, { taskId: 't9', decision: 'bo-sung', comment: 'Đề nghị bổ sung báo giá.', troLy: h.troLy, at: 0 })
  assert.deepEqual(here.went, [])
  assert.deepEqual(here.calls, [])
  const away = setup(h, { props: { trang: { loai: 'hop-viec' } } })
  await (await away.mount()).click('xac-nhan-lam-giup')
  assert.deepEqual(away.went, [['task', { id: 't9' }]])
})

test('the order only sorts the inbox view', async () => {
  const h = { viec: 'xep-viec', tieuDe: 'Thứ tự gợi ý', troLy: { viec: 'xep-viec', cau: 'x' }, muc: [{ id: 'c', dong: '1. C', lyDo: 'xem kỹ' }], boQua: [],
    xacNhan: { nhan: 'Sắp hộp việc theo thứ tự này', cach: 'sap-xep', sapXep: ['c', 'a'] }, phu: { nhan: 'Duyệt nhanh nhóm này', cau: 'duyệt giúp các hồ sơ hợp lệ' } }
  const s = setup(h, { props: { trang: { loai: 'hop-viec' } } })
  const asked = []
  const page = await mountSfc('features/tro-ly/TheLamGiup.vue', { h, callApi: async () => { throw new Error('no call') }, onXong: () => {}, onHoi: (c) => asked.push(c),
    trang: { loai: 'hop-viec' }, provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} } })
  await page.click('xac-nhan-lam-giup')
  assert.deepEqual(sapXep.value.ids, ['c', 'a'])
  await page.press('Duyệt nhanh nhóm này')
  assert.deepEqual(asked, ['duyệt giúp các hồ sơ hợp lệ'])
  assert.deepEqual(s.calls, [])
})

test('reminders: one press per row shows truthful queued/repeat/no-recipient status; a hand-over asks for its reason before sending', async () => {
  const nhac = { viec: 'nhac', tieuDe: 'Nhắc', troLy: { viec: 'nhac', cau: 'nhắc' }, boQua: [],
    muc: [{ id: 'overdue:a', dong: '7 hồ sơ', lyDo: 'Gửi một tin nhắc', body: { key: 'overdue:a' } }], xacNhan: { nhan: 'Gửi nhắc', cach: 'tung-dong', url: '/api/ban-tin/nhac' } }
  const queuedReply = {
    daGui: 2, trangThai: 'da-xep-hang', soHoSo: 7, daNhacTruocDo: 0, kenh: 'Mattermost',
    nguoiNhan: [{ username: 'tp.mkt', ten: 'Hoàng Thu Hà', soHoSo: 5 }, { username: 'tp.kho', ten: 'Ngô Thị Lan', soHoSo: 2 }],
    daNhac: [],
    thongBao: 'Đã xếp hàng nhắc 2 người duyệt qua Mattermost · 7 hồ sơ quá hạn.',
  }
  const s = setup(nhac, { reply: queuedReply })
  const page = await s.mount()
  await page.click('gui-overdue:a')
  assert.deepEqual(s.calls, [{ path: '/ban-tin/nhac', body: { key: 'overdue:a' } }])
  assert.equal(s.done.length, 1)
  assert.equal(s.done[0].gui['overdue:a'].trangThai, 'da-xep-hang')
  assert.equal(s.done[0].gui['overdue:a'].text, 'Đã xếp hàng nhắc 2 người duyệt qua Mattermost · 7 hồ sơ quá hạn.')

  const textOf = (n) => (n ? n.text + n.children.map(textOf).join('') : '')
  // Rendered assistant card with queued, repeat, and no-recipient outcomes never claims "Đã gửi"
  const renderedQueued = await setup(nhac, { props: { ketQua: s.done[0] } }).mount()
  assert.match(textOf(renderedQueued.el('gui-kq-overdue:a')), /Đã xếp hàng nhắc 2 người duyệt qua Mattermost · 7 hồ sơ quá hạn\./)
  assert.doesNotMatch(renderedQueued.text, /Đã gửi/)

  const renderedRepeat = await setup(nhac, { props: { ketQua: { gui: { 'overdue:a': { trangThai: 'da-nhac-hom-nay', tone: 'wait', text: 'Lời nhắc cho mục này đã được xếp hàng hôm nay.', detail: '' } } } } }).mount()
  assert.match(textOf(renderedRepeat.el('gui-kq-overdue:a')), /Lời nhắc cho mục này đã được xếp hàng hôm nay\./)
  assert.doesNotMatch(textOf(renderedRepeat.el('gui-kq-overdue:a')), /✓/)

  const renderedNone = await setup(nhac, { props: { ketQua: { gui: { 'overdue:a': { trangThai: 'khong-co-nguoi-nhan', tone: 'neutral', text: 'Không có người duyệt nào khác để nhắc.', detail: '' } } } } }).mount()
  assert.match(textOf(renderedNone.el('gui-kq-overdue:a')), /Không có người duyệt nào khác để nhắc\./)

  const giao = { viec: 'giao-tam', tieuDe: 'Giao tạm', troLy: { viec: 'giao-tam', cau: 'giao tạm cho Quân' }, boQua: [],
    muc: [{ id: 't1', dong: 'Mua máy in · chờ 5 ngày', lyDo: 'x' }, { id: 't2', dong: 'Mua bàn · chờ 4 ngày', lyDo: 'x' }],
    xacNhan: { nhan: 'Giao tạm cho Quân', cach: 'mot-lan', url: '/api/ban-tin/giao-tam', truongId: 'viec', body: { key: 'k', username: 'gd.khang', viec: [], lyDo: '' }, canLyDo: true } }
  const g = setup(giao, { reply: {} })
  const p2 = await g.mount()
  await p2.click('xac-nhan-lam-giup')
  assert.deepEqual(g.calls, [])
  assert.match(p2.text, /Hãy nêu lý do/)
  await p2.input('ly-do-giao-tam', 'trưởng phòng nghỉ phép')
  await p2.click('xac-nhan-lam-giup')
  assert.deepEqual(g.calls, [{ path: '/ban-tin/giao-tam', body: { key: 'k', username: 'gd.khang', viec: ['t1', 't2'], lyDo: 'trưởng phòng nghỉ phép' } }])
})

test('skipping does nothing but say so', async () => {
  const s = setup(DUYET)
  await (await s.mount()).click('bo-qua-lam-giup')
  assert.deepEqual(s.calls, [])
  assert.deepEqual(s.done, [{ boQua: true, text: 'Đã bỏ qua, không có gì được làm.' }])
})

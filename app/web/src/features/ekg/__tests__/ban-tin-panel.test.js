// SPDX-License-Identifier: Apache-2.0
// "Hôm nay anh/chị cần biết" at the top of the overview: one card per bulletin item with its number, verdict and buttons;
// nothing reaches the server before the reader confirms; hand-over needs a suggested person and a reason; a card marked as
// checked leaves; the summary is folded; the quiet line on an empty day, nothing for a reader without a bulletin.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mjs'
import { mountSfc } from '../../../../dev/mount-sfc.mjs'
import { banTin, banTinGiaoTam } from '../../../../dev/fixtures.js'

const SYNCED = '2026-11-07T07:29:47Z'
const TODAY = SYNCED.slice(0, 10)
const OVERDUE = 'overdue:duyet-to-trinh:tpReview'
const leader = () => ({ ...banTin('lead', { today: TODAY }), syncedAt: SYNCED })

// A fake server that records every call and answers as the BFF does.
function server() {
  const calls = []
  const callApi = async (path, opts = {}) => {
    calls.push({ path, method: opts.method ?? 'GET', body: opts.body })
    if (path.startsWith('/ban-tin/giao-tam?')) return banTinGiaoTam()
    if (path === '/ban-tin/giao-tam') return { daGiao: opts.body.viec.length }
    if (path === '/ban-tin/nhac') return { daGui: 2 }
    if (path === '/ban-tin/da-kiem-tra') return { ok: true }
    throw new Error(`unexpected ${path}`)
  }
  return { calls, callApi }
}

test('the leader sees one card per item: a number, a verdict, the buttons; the summary is folded', async () => {
  const data = leader()
  const html = await renderSfc('features/ekg/BanTinPanel.vue', { banTin: data })
  assert.match(html, new RegExp(`Hôm nay anh/chị cần biết ${data.the.length} việc`))
  // Five cards show; the rest wait behind "Xem thêm".
  for (const c of data.the.slice(0, 5)) assert.ok(html.includes(c.ketLuan), c.ketLuan)
  if (data.the.length > 5) assert.match(html, new RegExp(`Xem thêm ${data.the.length - 5} việc`))
  assert.match(html, /Nhắc người duyệt/)
  assert.match(html, /Giao tạm cho…/)
  assert.match(html, /Đã kiểm tra/)
  assert.match(html, /Cập nhật lúc 14:29/)
  assert.match(html, /Tóm tắt của trợ lý/)
  assert.ok(!html.includes(data.summary.text))
})

test('a unit head has no hand-over and no "Đã kiểm tra"', async () => {
  const html = await renderSfc('features/ekg/BanTinPanel.vue', { banTin: { ...banTin('tp', { today: TODAY }), syncedAt: SYNCED } })
  assert.match(html, /Nhắc người duyệt/)
  assert.doesNotMatch(html, /Giao tạm cho…/)
  assert.doesNotMatch(html, /Đã kiểm tra/)
})

test('Nhắc asks first and sends only on confirm', async () => {
  const { calls, callApi } = server()
  const page = await mountSfc('features/ekg/BanTinPanel.vue', { banTin: leader(), callApi })
  await page.click(`the-${OVERDUE}-nhac`)
  assert.equal(calls.length, 0)
  assert.match(page.text, /Gửi tin nhắn Chat cho những người duyệt bước này/)
  await page.press('Gửi nhắc')
  assert.deepEqual(calls, [{ path: '/ban-tin/nhac', method: 'POST', body: { key: OVERDUE } }])
  assert.match(page.text, /Đã nhắc 2 người\./)
})

test('Giao tạm: the suggestions load, nothing is sent without a person and a reason, then the choice goes as made', async () => {
  const { calls, callApi } = server()
  const page = await mountSfc('features/ekg/BanTinPanel.vue', { banTin: leader(), callApi })
  await page.click(`the-${OVERDUE}-giao-tam`)
  await page.settle()
  assert.equal(calls[0].path, `/ban-tin/giao-tam?key=${encodeURIComponent(OVERDUE)}`)
  assert.match(page.text, /Lê Thu Hà · Cùng Phòng Hành chính - Tổng hợp/)
  await page.press('Giao tạm')
  await page.check('giao-tam-nguoi-cv.hcth')
  await page.press('Giao tạm')
  await page.input('ban-tin-ly-do', 'ab')
  await page.press('Giao tạm')
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0, 'no person, then a short reason: nothing sent')
  await page.check('giao-tam-viec-task-od1', false)
  await page.input('ban-tin-ly-do', 'Chị Lan nghỉ phép')
  await page.press('Giao tạm')
  assert.deepEqual(calls.at(-1), { path: '/ban-tin/giao-tam', method: 'POST', body: { key: OVERDUE, viec: ['task-od2'], username: 'cv.hcth', lyDo: 'Chị Lan nghỉ phép' } })
  assert.match(page.text, /Đã giao 1 hồ sơ cho Lê Thu Hà\./)
})

test('Đã kiểm tra needs a reason, then the card leaves', async () => {
  const { calls, callApi } = server()
  const data = leader()
  const card = data.the.find((c) => c.code === 'sharedContact')
  const page = await mountSfc('features/ekg/BanTinPanel.vue', { banTin: data, callApi })
  await page.click(`the-${card.key}-da-kiem-tra`)
  await page.press('Đánh dấu')
  assert.equal(calls.length, 0)
  await page.input('ban-tin-ly-do', 'Đã gọi xác minh')
  await page.press('Đánh dấu')
  assert.deepEqual(calls, [{ path: '/ban-tin/da-kiem-tra', method: 'POST', body: { key: card.key, lyDo: 'Đã gọi xác minh' } }])
  assert.ok(!page.text.includes(card.ketLuan))
  assert.match(page.text, new RegExp(`Hôm nay anh/chị cần biết ${data.the.length - 1} việc`))
})

test('"Xem" opens the place of the item; "Hỏi trợ lý" hands its question up', async () => {
  const data = leader()
  const opened = []
  const asked = []
  const page = await mountSfc('features/ekg/BanTinPanel.vue', { banTin: data, onOpen: (l) => opened.push(l), onHoi: (q) => asked.push(q) })
  await page.click(`the-${OVERDUE}-xem`)
  assert.deepEqual(opened, [data.the.find((c) => c.key === OVERDUE).nut.at(-1).link])
  const budget = data.the.find((c) => c.code === 'budgetRunOut')
  await page.click(`the-${budget.key}-hoi`)
  assert.deepEqual(asked, [budget.nut[0].cau])
})

test('empty items with syncedAt renders the quiet line and clock; non-viewer response renders nothing', async () => {
  const emptyDay = await renderSfc('features/ekg/BanTinPanel.vue', {
    banTin: { level: null, items: [], the: [], summary: null, syncedAt: SYNCED, syncError: false },
  })
  assert.match(emptyDay, /Hôm nay chưa có điều gì cần chú ý\./)
  assert.match(emptyDay, /Cập nhật lúc 14:29/)
  assert.equal((await renderSfc('features/ekg/BanTinPanel.vue', { banTin: banTin('ctsv', { today: TODAY }) })).trim(), '')
  assert.equal((await renderSfc('features/ekg/BanTinPanel.vue', { banTin: null })).trim(), '')
})

test('syncError shows the warning alert and the last synced clock', async () => {
  const html = await renderSfc('features/ekg/BanTinPanel.vue', { banTin: { ...banTin('tp', { today: TODAY }), syncedAt: SYNCED, syncError: true } })
  assert.match(html, /Đồ thị chưa đồng bộ được, bản tin có thể đã cũ\./)
  assert.match(html, /Cập nhật lúc 14:29/)
})

test('hideEmpty suppresses the quiet empty card and emits empty, while keeping syncError and check notes visible', async () => {
  const empty = { level: null, items: [], the: [], summary: null, syncedAt: SYNCED, syncError: false }
  assert.equal((await renderSfc('features/ekg/BanTinPanel.vue', { banTin: empty, hideEmpty: true })).trim(), '')

  const withErr = await renderSfc('features/ekg/BanTinPanel.vue', { banTin: { ...empty, syncError: true }, hideEmpty: true })
  assert.match(withErr, /Đồ thị chưa đồng bộ được/)
  assert.match(withErr, /Cập nhật lúc 14:29/)

  const states = []
  const { callApi } = server()
  const oneCard = { ...leader(), the: [leader().the.find((c) => c.code === 'sharedContact')] }
  const page = await mountSfc('features/ekg/BanTinPanel.vue', { banTin: oneCard, callApi, hideEmpty: true, onEmpty: (v) => states.push(v) })
  assert.deepEqual(states, [false])
  await page.click(`the-${oneCard.the[0].key}-da-kiem-tra`)
  await page.input('ban-tin-ly-do', 'Đã gọi xác minh')
  await page.press('Đánh dấu')
  assert.deepEqual(states, [false, true])
  assert.match(page.text, /Đã ghi nhận, mục này rời bản tin\./)
  assert.doesNotMatch(page.text, /Hôm nay chưa có điều gì cần chú ý/)
})

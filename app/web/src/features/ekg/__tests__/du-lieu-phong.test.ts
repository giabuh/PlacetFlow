// SPDX-License-Identifier: Apache-2.0
// "Dữ liệu của phòng tôi": one row per file, its history behind "Chi tiết", and the ?muc=cua-toi&nguon= landing.
import { test } from 'node:test'
import { register } from 'node:module'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { RUN, ROUTE } from '../../../core/run.ts'

register('./api-feed-hook.mts', import.meta.url) // after mount-sfc's hook, so it answers first

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()
const nguon = (o: Record<string, unknown>) => ({ slug: 'qua-tang', view: 'ngoai_qua', ten: 'Quà tặng', phongBan: 'Phòng Marketing', donVi: 'mkt', soDong: 12, docLuc: ago(2),
  dangKy: 'hoat-dong', laTruong: true, phuTrach: null, columns: [], banGanDay: [{ so: 2, tai_luc: ago(2), tai_boi: 'tp.mkt', them: 1, bot: 0, sua: 0 }], ...o })
const ME = (list: unknown[], donVi: unknown[] = [{ ma: 'mkt', ten: 'Phòng Marketing' }]) => ({ nguon: list, donVi, nhanSu: [], concepts: {} })

let answer: unknown
;(globalThis as Record<string, unknown>).__api = async () => structuredClone(answer)

const mount = (data: unknown, query: Record<string, string> = {}) => {
  answer = data
  const route = ref({ name: 'lien-thong', params: {}, query })
  const loaded: unknown[] = []
  return mountSfc('features/ekg/DuLieuPhong.vue', { busy: '', onLoaded: (m: unknown) => loaded.push(m),
    provide: { [RUN]: async (_l: string, f: () => unknown) => f(), [ROUTE]: route } }).then((page) => ({ page, route, loaded }))
}

test('each file is one row; the history, owner and template wait behind "Chi tiết"', async () => {
  const { page, loaded } = await mount(ME([nguon({}), nguon({ slug: 'cu', ten: 'Cũ', docLuc: ago(45), dangKy: 'chua-dang-ky' })]))
  assert.equal(loaded.length, 1, 'the loaded payload is emitted once')
  assert.ok(page.el('nguon-qua-tang') && page.el('nguon-cu'))
  assert.match(page.text, /Quà tặng/)
  assert.doesNotMatch(page.text, /Đang dùng làm căn cứ/, 'an active file shows no state badge')
  assert.match(page.text, /Chưa đăng ký/)
  assert.match(page.text, /45 ngày/, 'a stale file says how many days')
  assert.doesNotMatch(page.text, /Tải tệp mẫu|Người tải bản mới/)
  assert.equal(page.el('nguon-chi-tiet-qua-tang'), null)
  await page.press('Chi tiết')
  assert.ok(page.el('nguon-chi-tiet-qua-tang'))
  assert.match(page.text, /Tải tệp mẫu/)
  assert.match(page.text, /Bản 2/)
})

test('no files: one line; a head still sees the upload button, others see no panel', async () => {
  const head = await mount(ME([]))
  assert.match(head.page.text, /Chưa có tệp nào\./)
  assert.match(head.page.text, /Tải tệp lên/)
  const other = await mount(ME([], []))
  assert.equal(other.page.text, '')
})

test('?muc=cua-toi&nguon= scrolls to the row and offers its new version, also when the query changes later', async () => {
  const { page } = await mount(ME([nguon({})]), { muc: 'cua-toi', nguon: 'qua-tang' })
  await page.settle()
  assert.equal(page.focused, 'nguon-qua-tang')
  assert.match(page.text, /Tải bản mới: Quà tặng/, 'the upload form of that file opens')
  const late = await mount(ME([nguon({})]))
  assert.equal(late.page.focused, null)
  late.route.value = { ...late.route.value, query: { muc: 'cua-toi', nguon: 'qua-tang' } }
  await late.page.settle()
  assert.equal(late.page.focused, 'nguon-qua-tang')
  assert.match(late.page.text, /Tải bản mới: Quà tặng/)
})

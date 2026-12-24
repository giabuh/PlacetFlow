// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { LY_DO, coHang, daCho, docQuay, duocBaoVang, ghiQuay, tongCho } from '../hang-cho.ts'
import { RUN } from '../../../core/run.ts'
import { noAnswer } from '../../../core/api-error.ts'
import { LY_DO_UU_TIEN } from '../../../../../server/hang-cho/routes.ts'
import type { DangGoi, HangCho } from '../../../../../server/dich-vu/types.ts'

const goi = (over: Partial<DangGoi> = {}): DangGoi => ({ taskId: 't1', so: 'A-014', tieuDe: 'Hộ tịch', buoc: 'Tiếp nhận', quay: 'Quầy 3', goiLuc: '2026-12-07T02:41:00.000Z', goiLai: 0, uuTien: false, coPhieu: true, doiChieu: null, chuyenToi: [], ...over })
const hang = (over: Partial<HangCho> = {}): HangCho => ({ nhom: [{ ma: 'quay-ho-tich', cho: 3, uuTien: 1 }], dangGoi: null, cho: [{ so: 'A-015', tieuDe: 'Hộ tịch', uuTien: true, taoLuc: '2026-12-07T02:30:00.000Z' }], ...over })
const ROLES = [{ ma: 'quay-ho-tich', ten: 'Quầy hộ tịch' }, { ma: 'quay-tu-phap', ten: 'Quầy tư pháp' }]
const ve = (props: Record<string, unknown>) => renderSfc('features/hang-cho/QuayGoi.vue', { hang: hang(), quay: 'Quầy 3', roles: ROLES, ...props })
// The filled blue button of the design system: one per state.
const chinh = (html: string): number => html.split('border-blue bg-blue ').length - 1

test('the counter name is kept on this machine, trimmed and at most 40 characters', () => {
  const m = new Map<string, string>()
  const kho = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } } as unknown as Storage
  assert.equal(docQuay(kho), '')
  assert.equal(ghiQuay(kho, '  Quầy 3  '), 'Quầy 3')
  assert.equal(docQuay(kho), 'Quầy 3')
  assert.equal(ghiQuay(kho, 'x'.repeat(60)).length, 40)
  assert.equal(docQuay(null), '')
})

test('who has a line, how many wait, when "did not come" is offered, which reasons a priority takes', () => {
  assert.equal(tongCho(hang({ nhom: [{ ma: 'a', cho: 3, uuTien: 1 }, { ma: 'b', cho: 2, uuTien: 0 }] })), 5)
  assert.equal(coHang(null), false)
  assert.equal(coHang(hang({ nhom: [] })), false)
  assert.equal(coHang(hang({ nhom: [], dangGoi: goi() })), true)
  assert.equal(coHang(hang({ nhom: [{ ma: 'a', cho: 0, uuTien: 0 }] })), true, 'an empty line is still a line')
  assert.equal(duocBaoVang(goi()), false, 'call again once first')
  assert.equal(duocBaoVang(goi({ goiLai: 1 })), true)
  assert.equal(duocBaoVang(goi({ goiLai: 2, coPhieu: false })), false, 'an internal task has no number to close')
  assert.deepEqual(Object.fromEntries(LY_DO), LY_DO_UU_TIEN, 'the list is the server\'s: it refuses any other reason')
})

test('how long somebody waits is said in minutes, then hours', () => {
  const now = Date.parse('2026-12-07T03:00:00.000Z'), sau = (phut: number) => daCho(new Date(now - phut * 60_000).toISOString(), now)
  assert.deepEqual([0, 12, 59, 60, 95].map(sau), ['vừa tới', 'chờ 12 phút', 'chờ 59 phút', 'chờ 1 giờ', 'chờ 1 giờ 35 phút'])
  assert.equal(sau(-3), 'vừa tới', 'the clock of the machine is a little behind')
  assert.equal(daCho('', now), '')
})

test('first the page asks which counter this is', async () => {
  const html = await ve({ quay: '' })
  assert.ok(html.includes('id="hc-quay"'))
  assert.ok(!html.includes('Gọi số tiếp theo'))
  assert.equal(chinh(html), 1)
})

test('a counter without a name is asked for one, not ignored', async () => {
  const sent: unknown[] = []
  const page = await mountSfc('features/hang-cho/QuayGoi.vue', { hang: hang(), quay: '', roles: ROLES, onDatQuay: (v: unknown) => sent.push(v) })
  await page.press('Lưu')
  assert.match(page.text, /Gõ tên quầy để bắt đầu gọi số/)
  assert.equal(page.focused, 'hc-quay')
  assert.deepEqual(sent, [])
})

test('nobody called: one large button with the next number on it, how many wait, who is next', async () => {
  const html = await ve({})
  assert.match(html, /Gọi A-015/)
  assert.ok(html.includes('3 người đang chờ') && html.includes('Sắp tới lượt') && html.includes('Ưu tiên'))
  assert.ok(!html.includes('Xong'))
  assert.equal(chinh(html), 1)
  const trong = await ve({ hang: hang({ nhom: [{ ma: 'quay-ho-tich', cho: 0, uuTien: 0 }], cho: [] }) })
  assert.ok(trong.includes('Chưa có ai chờ') && !trong.includes('id="goi-so"'))
})

test('a number at the counter: "Xong" is the one main button, and one press also calls the next', async () => {
  const viec = { id: 't1', details: [{ id: 'hoTen', name: 'Họ và tên', value: 'N. V. An' }], form: [{ id: 'ketQua', name: 'Kết quả', type: 'string', writable: true }] }
  const html = await ve({ hang: hang({ dangGoi: goi() }), viec })
  assert.ok(html.includes('A-014') && html.includes('Tiếp nhận') && html.includes('09:41'))
  assert.ok(html.includes('Họ và tên') && html.includes('N. V. An') && html.includes('id="f-ketQua"'))
  assert.ok(html.includes('Gọi lại') && html.includes('Đối chiếu căn cước') && html.includes('Xong và gọi A-015'))
  assert.ok(!html.includes('Không đến'))
  assert.equal(chinh(html), 1)
  assert.ok(!(await ve({ hang: hang({ dangGoi: goi(), cho: [] }), viec })).includes('Xong và gọi'), 'nobody is left to call')
})

test('"Xong" checks the form first, and waits while the form is not there', async () => {
  const sent: unknown[][] = []
  const mo = (viec: unknown, viecLoi = '') => mountSfc('features/hang-cho/QuayGoi.vue', { hang: hang({ dangGoi: goi() }), quay: 'Quầy 3', roles: ROLES, viec, viecLoi, onXong: (...v: unknown[]) => sent.push(v) })
  const page = await mo({ id: 't1', details: [], form: [{ id: 'ketQua', name: 'Kết quả', type: 'string', writable: true, required: true }] })
  await page.click('xong')
  await page.click('xong-goi')
  assert.deepEqual(sent, [])
  assert.equal(page.focused, 'f-ketQua')
  const chua = await mo(null, 'Không kết nối được máy chủ')
  assert.match(chua.text, /Chưa tải được thông tin của số này: Không kết nối được máy chủ/)
  assert.ok(chua.need('xong').props.disabled)
})

test('"Xong" sends an amount as digits, as the form reads it', async () => {
  const sent: unknown[] = []
  const page = await mountSfc('features/hang-cho/QuayGoi.vue', { hang: hang({ dangGoi: goi() }), quay: 'Quầy 3', roles: ROLES, onXong: (...v: unknown[]) => sent.push(v),
    viec: { id: 't1', details: [], form: [{ id: 'lePhi', name: 'Lệ phí', type: 'long', writable: true, value: '12.500.000' }, { id: 'ma', name: 'Mã', type: 'string', writable: true, value: '1.200' }] } })
  await page.press('Xong')
  await page.press('Xong và gọi A-015')
  assert.deepEqual(sent, [[{ lePhi: '12500000', ma: '1.200' }, false], [{ lePhi: '12500000', ma: '1.200' }, true]])
})

test('what depends on the number: absent after a repeat call, transfer when there is somewhere to send, checks only for a public number', async () => {
  const mo = async (over: Partial<DangGoi>) => { const page = await mountSfc('features/hang-cho/QuayGoi.vue', { hang: hang({ dangGoi: goi(over) }), quay: 'Quầy 3', roles: ROLES }); await page.click('viec-khac'); return page.text }
  const lai = await mo({ goiLai: 1, chuyenToi: ['quay-tu-phap'], uuTien: true, doiChieu: 'khop' })
  for (const chu of ['Không đến', 'Trả về hàng', 'Chuyển sang nơi khác', 'đã gọi lại 1 lần', 'Căn cước khớp']) assert.ok(lai.includes(chu), chu)
  assert.ok(!lai.includes('Đánh dấu ưu tiên'), 'already a priority')
  const noiBo = await mo({ so: null, tieuDe: 'Máy in hỏng', coPhieu: false, goiLai: 3 })
  assert.ok(noiBo.includes('Máy in hỏng') && noiBo.includes('Đánh dấu ưu tiên'))
  assert.ok(!noiBo.includes('Không đến') && !noiBo.includes('Đối chiếu căn cước') && !noiBo.includes('Chuyển sang nơi khác'))
})

// The page around it: one line at the server, two numbers in it.
async function trang(over: Record<string, (body: unknown) => unknown> = {}) {
  const cho = (so: string) => ({ so, tieuDe: so, uuTien: false, taoLuc: '2026-12-07T02:30:00.000Z' })
  const may = { hang: hang({ dangGoi: goi(), cho: [cho('A-015'), cho('A-016')] }), sent: [] as [string, unknown][], line: null as { cho: unknown[] } | null }
  globalThis.localStorage = { getItem: () => 'Quầy 3', setItem() {} } as unknown as Storage
  const page = await mountSfc('features/hang-cho/HangCho.vue', { roles: ROLES, busy: '', onLine: (v: { cho: unknown[] }) => { may.line = v }, provide: { [RUN]: async (_: string, fn: () => unknown) => fn() },
    callApi: async (path: string, o?: { method?: string; body?: unknown }) => {
      if (o?.method === 'POST') may.sent.push([path, o.body])
      if (over[path]) return over[path](o?.body)
      if (path === '/hang-cho') return structuredClone(may.hang)
      if (path === '/hang-cho/goi') { const [dau, ...sau] = may.hang.cho; may.hang = hang({ dangGoi: goi({ taskId: 't-' + dau!.so, so: dau!.so }), cho: sau }); return { task: may.hang.dangGoi } }
      if (o?.method === 'POST') { may.hang = hang({ cho: may.hang.cho }); return { ok: true } }
      return { id: path.split('/')[2], details: [], form: [] }
    } }) as Awaited<ReturnType<typeof mountSfc>> & { unmount: () => void }
  const cho2 = async () => { for (let i = 0; i < 6; i++) await page.settle() }
  await cho2()
  return { page, may, yen: cho2, so: () => page.find((p) => 'data-so' in p)?.text }
}

test('"Xong và gọi A-015" is one press: the number is done, the next one stands there, and the page says so', async () => {
  const { page, may, yen, so } = await trang()
  assert.equal(so(), 'A-014')
  await page.click('xong-goi')
  await yen()
  assert.deepEqual(may.sent.map(([p]) => p), ['/tasks/t1', '/hang-cho/goi'])
  assert.equal(so(), 'A-015')
  assert.match(page.text, /Đã xong số A-014\./)
  assert.equal(may.line!.cho.length, 1, 'the menu counts the line this page shows')
  page.unmount()
})

test('"Xong" whose answer was lost: done when the number has left the counter, else the error stays and nobody is called', async () => {
  const mat = await trang({ '/tasks/t1': (body) => { if (!body) return { id: 't1', details: [], form: [] }; mat0.hang = hang({ cho: mat0.hang.cho }); throw noAnswer(true) } })
  const mat0 = mat.may
  await mat.page.click('xong')
  await mat.yen()
  assert.match(mat.page.text, /Đã xong số A-014\./)
  mat.page.unmount()
  const con = await trang({ '/tasks/t1': (body) => { if (!body) return { id: 't1', details: [], form: [] }; throw noAnswer(true) } })
  await con.page.click('xong-goi')
  await con.yen()
  assert.equal(con.so(), 'A-014')
  assert.deepEqual(con.may.sent.map(([p]) => p), ['/tasks/t1'])
  assert.match(con.page.text, /Mất kết nối khi đang gửi/)
  con.page.unmount()
})

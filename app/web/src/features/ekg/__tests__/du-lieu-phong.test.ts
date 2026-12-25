// SPDX-License-Identifier: Apache-2.0
// Dữ liệu của phòng: what waits for the reader, their files and sources, and what others are putting right.
import { test } from 'node:test'
import { register } from 'node:module'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { NAVIGATE, REFRESH, ROUTE } from '../../../core/run.ts'

register('./api-feed-hook.mts', import.meta.url) // after mount-sfc's hook, so it answers first

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()
const file = (o: Record<string, unknown> = {}) => ({ slug: 'qua', view: 'ngoai_qua', ten: 'Quà tặng', phongBan: 'Phòng Marketing', donVi: 'mkt', soDong: 12, docLuc: ago(2),
  dangKy: 'hoat-dong', laTruong: true, phuTrach: null, columns: [], banGanDay: [{ so: 2, tai_luc: ago(2), tai_boi: 'tp.mkt', them: 1, bot: 0, sua: 0 }], ...o })
const MINE = (nguon: unknown[] = [file()], donVi: unknown[] = [{ code: 'mkt', name: 'Phòng Marketing' }]) => ({ nguon, donVi, nhanSu: [{ ma: 'nv.mkt', ten: 'Vũ Đức Long', donVi: 'mkt' }], concepts: {} })
const conflict = (o: Record<string, unknown> = {}) => ({ id: 3, loai: 'xung-dot', state: 'mo', unit: 'mkt', unitName: 'Phòng Marketing', title: 'Dữ liệu lệch', view: 'ngoai_qua', taoLuc: ago(1), viecId: 'tk-3', ...o })
const MAP = (open: unknown[] = []) => ({ links: [], open, sources: [{ key: 'a', view: 'ngoai_qua', label: 'Quà tặng', department: 'Phòng Marketing', records: 12, linked: 1, tep: true }, { key: 'b', view: 'kho_ts', label: 'Tài sản', department: 'Kho vận', records: 3, linked: 1, tep: false }] })
const PROPOSAL = { id: 3, loai: 'xung-dot', conceptLabel: 'Số tài khoản', entityLabel: 'An Phát', master: { department: 'Phòng Mua hàng' }, deviating: { view: 'ngoai_qua' },
  members: [{ view: 'ngoai_qua', department: 'Phòng Marketing', value: '190355550770' }, { view: 'mh', department: 'Phòng Mua hàng', value: '190355550777', master: true }] }
const ticket = (o: Record<string, unknown> = {}) => ({ id: 7, ma: 'PT-000007', view: 'ngoai_qua', nguon: 'Quà tặng', phongBan: 'Phòng Marketing', donVi: 'mkt', thaoTac: 'sua', ['kh' + 'oa']: { cot: 'ma', nhan: 'Mã', giaTri: 'Q1' }, truong: [{ cot: 'gia', nhan: 'Giá', cu: '1', moi: '2', khaiNiem: null }],
  lyDo: { loai: 'ho-so', tieuDe: 'Đổi giá' }, hoSo: 'p', trangThai: 'da-khop', muc: 'tep', taoLuc: ago(3), doiLuc: ago(1), khopLuc: ago(1), khopBan: null, loiNhan: null, guiLoi: null, quaHan: false, nhatKy: [], ...o })
const GROUPS = (phieu: unknown[] = [], o: Record<string, unknown> = {}) => ({ nguon: [{ view: 'ngoai_qua', nhan: 'Quà tặng', phongBan: 'Phòng Marketing', donVi: 'mkt', muc: 'tep', apNgay: false, coDiaChi: false, laChu: true, phieu, ...o }] })

type Sent = [string, { method?: string; body?: unknown } | undefined]
async function mount(answers: Record<string, unknown> = {}, props: Record<string, unknown> = {}, query: Record<string, string> = {}) {
  const sent: Sent[] = [], uploads: boolean[] = [], refreshed: number[] = []
  const all: Record<string, unknown> = { '/lien-thong/cua-toi': MINE(), '/lien-thong/ban-do': MAP(), '/lien-thong/phieu': GROUPS(), ...answers }
  ;(globalThis as Record<string, unknown>).__api = async (path: string, o?: Sent[1]) => {
    sent.push([path, o])
    const a = o?.method ? all[`${o.method} ${path}`] ?? { ok: true } : all[path]
    if (a instanceof Error) throw a
    return structuredClone(a)
  }
  const route = ref({ name: 'lienThong', params: {}, query })
  const page = await mountSfc('features/ekg/DuLieuPhong.vue', { ...props, onUploads: (can: boolean) => uploads.push(can), provide: { [NAVIGATE]: () => {}, [ROUTE]: route, [REFRESH]: async () => { refreshed.push(1) } } })
  for (let i = 0; i < 6; i++) await page.settle()
  return { page, sent, uploads, all, refreshed }
}

test('nothing to do: no such part, the files with their age, and a head may upload', async () => {
  const { page, uploads } = await mount()
  assert.equal(page.el('can-xu-ly'), null)
  assert.equal(page.el('yeu-cau-sua'), null)
  assert.match(page.text, /Quà tặng12 dòng · cập nhật/)
  assert.doesNotMatch(page.text, /Tự cập nhật/)
  assert.doesNotMatch(page.text, /Tài sản/, 'the sources of other units are not this head\'s')
  assert.deepEqual(uploads, [true])
})

test('an old file, one whose meaning is missing, and nobody\'s data', async () => {
  const { page } = await mount({ '/lien-thong/cua-toi': MINE([file({ docLuc: ago(45) }), file({ slug: 'moi', view: 'ngoai_moi', ten: 'Mới', dangKy: 'chua-dang-ky' })]) })
  assert.match(page.text, /Đã cũ/)
  assert.match(page.text, /MớiChưa dùng được/)
  assert.match(page.text, /Làm nốt/)
  const none = await mount({ '/lien-thong/cua-toi': MINE([]), '/lien-thong/ban-do': { ...MAP(), sources: [] } })
  assert.match(none.page.text, /Chưa có dữ liệu nào/)
})

test('the name of a data set opens its rows for whoever may read them, and stays a name for the others', async () => {
  const link = (page: { find: (test: (p: Record<string, unknown>) => unknown) => unknown }) => page.find((p) => p.href === '#/lien-thong/tep/qua')
  assert.ok(link((await mount({ '/lien-thong/cua-toi': MINE([file({ xemDuoc: true })]) })).page))
  assert.equal(link((await mount()).page), null)
})

test('the software of the unit opens its rows for the head; what stays shut has a lock and the list says who may open it (H40)', async () => {
  const own = (o: Record<string, unknown> = {}) => ({ nguon: [...GROUPS().nguon, { view: 'kt_dt', nhan: 'Đối tượng', phongBan: 'Phòng Marketing', donVi: 'mkt', muc: 'tu-doc', apNgay: false, coDiaChi: false, laChu: true, xemDuoc: true, phieu: [], ...o }] })
  const map = { ...MAP(), sources: [...MAP().sources, { key: 'c', view: 'kt_dt', label: 'Đối tượng', department: 'Phòng Marketing', records: 10, linked: 1, tep: false }] }
  const mine = MINE([file({ xemDuoc: true })])
  const { page } = await mount({ '/lien-thong/phieu': own(), '/lien-thong/ban-do': map, '/lien-thong/cua-toi': mine })
  assert.ok(page.find((p) => p.href === '#/lien-thong/tep/kt_dt?tu=phan-mem'))
  assert.match(page.text, /10 dòng · đọc từ phần mềm của phòng/)
  assert.doesNotMatch(page.text, /hình khóa|Không mở được/)
  const people = await mount({ '/lien-thong/phieu': own({ xemDuoc: false }), '/lien-thong/ban-do': map, '/lien-thong/cua-toi': mine })
  assert.match(people.page.text, /có thông tin cá nhân chỉ xem được trong phần mềm của phòng.*Không mở được: .*Đối tượng/)
  const board = await mount({ '/lien-thong/phieu': own({ laChu: false, xemDuoc: false }), '/lien-thong/ban-do': map, '/lien-thong/cua-toi': MINE([], []) })
  assert.match(board.page.text, /Dòng có hình khóa: chỉ trưởng đơn vị giữ dữ liệu đó mở được/)
})

test('what another unit has to settle about data that is not here is left out for a head, and stays for who answers for no unit', async () => {
  const theirs = conflict({ id: 9, unit: 'kho', unitName: 'Kho vận', view: 'kho_ts', viecId: undefined })
  assert.equal((await mount({ '/lien-thong/ban-do': MAP([theirs]) })).page.el('yeu-cau-sua'), null)
  const board = await mount({ '/lien-thong/ban-do': MAP([theirs]), '/lien-thong/cua-toi': MINE([], []) })
  assert.ok(board.page.el('yeu-cau-sua'))
  assert.ok((await mount({ '/lien-thong/ban-do': MAP([{ ...theirs, view: 'ngoai_qua' }]) })).page.el('yeu-cau-sua'), 'about data of this unit')
})

test('what a file cannot do leads to a register: made here by whoever may, and otherwise the page says who', async () => {
  const words = (await mount()).page.text
  assert.match(words, /nhắc ngày kiểm tra.*Trưởng đơn vị của bạn, hoặc Quản trị quy trình/i)
  const { page } = await mount(undefined, { taoSo: true })
  assert.ok(page.find((p) => p.href === '#/so-du-lieu/tao'))
  assert.doesNotMatch(page.text, /Trưởng đơn vị của bạn/)
})

test('two values that differ stand in the row, and following the other department is one confirmed press', async () => {
  const { page, sent, refreshed } = await mount({ '/lien-thong/ban-do': MAP([conflict()]), '/tasks/tk-3/lien-thong': PROPOSAL })
  assert.match(page.text, /Cần bạn xử lý \(1\)/)
  assert.match(page.text, /Phòng bạn ghi 190355550770, Phòng Mua hàng ghi 190355550777/)
  await page.press('Sửa theo …0777')
  assert.match(page.need('ai-sua').text, /PlacetFlow không tự sửa được.*Việc cần làm/, 'who corrects it, before the press')
  await page.press('Đồng ý, tôi sẽ sửa'); await page.settle(); await page.settle()
  assert.deepEqual(sent.find(([p, o]) => p === '/tasks/tk-3' && o?.method === 'POST')![1]!.body, { values: { decision: 'da-sua' } })
  assert.equal(sent.filter(([p]) => p === '/lien-thong/ban-do').length, 2, 'the list is read again')
  assert.equal(refreshed.length, 1, 'and the work of the whole page, which held this task')
})

test('keeping one\'s own value asks why; a refusal stays in the sheet', async () => {
  const { page, sent } = await mount({ '/lien-thong/ban-do': MAP([conflict()]), '/tasks/tk-3/lien-thong': PROPOSAL, 'POST /tasks/tk-3': new Error('Máy chủ bận') })
  await page.press('Phòng tôi đúng')
  await page.press('Giữ giá trị của phòng tôi')
  assert.match(page.text, /Hãy ghi lý do/)
  assert.ok(!sent.some(([, o]) => o?.method === 'POST'))
  ;(page.need('ly-do-giu').props['onUpdate:modelValue'] as (v: string) => void)('Hợp đồng ghi số này')
  await page.settle()
  await page.press('Giữ giá trị của phòng tôi'); await page.settle(); await page.settle()
  assert.deepEqual(sent.find(([, o]) => o?.method === 'POST')![1]!.body, { values: { decision: 'chap-nhan', lyDo: 'Hợp đồng ghi số này' } })
  assert.match(page.text, /Máy chủ bận/)
})

test('a conflict without a department to follow opens its own step', async () => {
  const { page } = await mount({ '/lien-thong/ban-do': MAP([conflict()]), '/tasks/tk-3/lien-thong': { ...PROPOSAL, master: null } })
  assert.equal(page.find((p) => p.href === '#/viec/tk-3' || String(p.href).includes('tk-3'))?.tag, 'a')
  assert.doesNotMatch(page.text, /Phòng tôi đúng/)
})

test('a link to a ticket that is over opens that part of the list and lands on its row', async () => {
  const { page } = await mount({ '/lien-thong/phieu': GROUPS([ticket()]) }, {}, { phieu: '7' })
  assert.equal(page.focused, 'phieu-7')
  assert.match(page.text, /Sửa Q1 trong Quà tặngĐã xong/)
})

test('one part that fails says so and leaves the others; without the map only the files are read', async () => {
  const { page } = await mount({ '/lien-thong/phieu': new Error('Lỗi 503') })
  assert.match(page.text, /Chưa tải được các yêu cầu sửa: Lỗi 503/)
  assert.match(page.text, /Quà tặng/)
  const named = await mount({ '/lien-thong/cua-toi': MINE([file({ laTruong: false })], []) }, { banDo: false })
  assert.deepEqual(named.sent.map(([p]) => p), ['/lien-thong/cua-toi'])
  assert.deepEqual(named.uploads, [false])
  assert.match(named.page.text, /Tải bản mới/)
})

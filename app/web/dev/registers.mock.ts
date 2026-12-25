// SPDX-License-Identifier: Apache-2.0
import { access, lifecycle, teamsOf, type Actor, type Book, type Summary, type Unit } from '../../server/registers/model.ts'
import type { LinkedCase } from '../../server/registers/cases.ts'
import type { UnitRegisters } from '../../server/registers/routes.ts'
import { today } from '../../server/workflow/day.ts'
import { BULLETIN_UNITS, roles } from './fixtures.ts'
import { registerMemory } from './register-memory.ts'

const UNITS: Unit[] = BULLETIN_UNITS.map((u) => ({ id: u.ma_dv, name: u.ten, head: u.nhom_truong }))
// Who is in which unit, by login; nv is an ordinary person of the unit that tp heads.
const STAFF: Record<string, string> = { 'tp.hcth': 'hcth', 'nv.hcth': 'hcth', 'nv.minhanh': 'hcth', 'cv.hcth': 'hcth', 'nv.qtvt': 'qtvt' }
const memory = registerMemory(() => teamsOf(roles()), () => UNITS, () => STAFF)
const { books, rows, open } = memory
// The cases of the first row of the demo registers: one still open, one refused, and one the viewer may not see.
const cases: LinkedCase[] = [
  { href: '#/de-nghi/pi-1', process: 'Báo hỏng thiết bị', title: 'Máy in tầng 2 kẹt giấy liên tục', status: 'Kiểm tra tại chỗ', startedAt: '2026-12-18T02:10:00Z', endedAt: null },
  { href: null, process: 'Báo hỏng thiết bị', title: 'Thay trống mực', status: 'Từ chối', startedAt: '2026-10-02T03:00:00Z', endedAt: '2026-10-05T08:30:00Z' },
  { href: null, process: null, title: null, status: null, startedAt: '2026-06-11T01:00:00Z', endedAt: null },
]
const workflows = () => [
  { key: 'bao-hong', name: 'Báo hỏng thiết bị', columns: ['Ghi chú'], allowedAt: '2026-11-20T02:00:00Z' },
  { key: 'muon-thiet-bi', name: 'Mượn thiết bị cho sự kiện ngoài cơ quan', columns: [], allowedAt: '2026-10-02T02:00:00Z' },
]
// What the Studio mock checks a register link against: every register but the demo owner's.
export const ownBook = (id?: string) => structuredClone(books.find((b) => b.id === id && b.owner !== 'asset-owner'))
const uuid = (n: number) => String(n).padStart(8, '0') + '-0000-4000-8000-000000000000'
// ?so-luong=N gives the viewer N registers; from the third on, two of them cannot take rows from a workflow.
function seed(count: number, id: string) {
  const book = (n: number, name: string, fields: Book['fields'], more: Partial<Book> = {}) => books.push({ id: uuid(n), owner: id, readers: [], editor: null, parent: null, revision: 1, name, fields, ...more })
  book(1, 'Hàng trong kho', [{ name: 'Mã hàng', type: 'text', required: true }, { name: 'Số lượng dự kiến', type: 'number', required: false }, { name: 'Tình trạng kiểm tra', type: 'status', required: true }, { name: 'Ngày nhập gần nhất', type: 'date', required: false }])
  if (count > 1) book(2, 'Vị trí trong kho', [{ name: 'Khu vực', type: 'text', required: true }], { parent: uuid(1) })
  if (count > 2) book(3, 'Tài sản của phòng khác', [{ name: 'Tên', type: 'text', required: true }], { owner: 'chu-so-khac', readers: ['quan-tri-quy-trinh'] })
  if (count > 3) book(4, 'Danh mục vật tư, phụ tùng và thiết bị dùng chung cho tất cả các kho khu vực', Array.from({ length: 12 }, (_, i) => ({ name: 'Thông tin kỹ thuật bổ sung của vật tư số ' + (i + 1), type: i % 3 ? 'text' as const : 'number' as const, required: i === 1 })))
  for (let n = 5; n <= count; n++) book(n, 'Sổ theo dõi ' + n, [{ name: 'Tên', type: 'text', required: false }])
  for (const b of books) rows.set(b.id, [])
}
// ?so=mau: registers in use. Equipment with reminders, sixty rows, long words; one that hangs on it; one of somebody else; one retired.
function seedUsed(id: string, manager: boolean) {
  const owner = manager ? id : 'asset-owner'
  const day = (offset: number) => new Date(Date.parse(today()) + offset * 86_400_000).toISOString().slice(0, 10)
  const things = ['Máy in Canon LBP 2900', 'Máy chiếu hội trường A có màn treo tường và bộ khuếch đại âm thanh dùng cho hội nghị trên hai trăm người', 'Máy lạnh phòng họp', 'Máy photocopy Ricoh', 'Bình chữa cháy tầng 3']
  books.push(
    { id: uuid(101), owner, readers: ['ctsv'], editor: null, parent: null, revision: 1, name: 'Thiết bị văn phòng', fields: [
      { name: 'Tên thiết bị', type: 'text', required: true }, { name: 'Nhóm phụ trách', type: 'team', required: false }, { name: 'Ngày kiểm tra', type: 'date', required: false },
      { name: 'Giá mua', type: 'number', required: false }, { name: 'Ghi chú', type: 'text', required: false }, { name: 'Tình trạng', type: 'lifecycle', required: true }] },
    { id: uuid(102), owner, readers: [], editor: 'ctsv', parent: uuid(101), revision: 1, name: 'Lịch sử sửa chữa', fields: [{ name: 'Nội dung', type: 'text', required: true }, { name: 'Kết quả', type: 'status', required: true }, { name: 'Ngày sửa', type: 'date', required: false }] },
    { id: uuid(103), owner: 'chu-so-khac', readers: ['ctsv'], editor: null, parent: null, revision: 1, name: 'Danh bạ nhà cung cấp dịch vụ bảo trì, sửa chữa và cung ứng vật tư', fields: [{ name: 'Tên', type: 'text', required: true }, { name: 'Điện thoại', type: 'text', required: false }] },
    { id: uuid(105), owner: 'tp.hcth', readers: ['ban-giam-doc', 'tp-qtvt'], editor: null, unit: 'hcth', unit_edit: false, parent: null, revision: 1, name: 'Tồn kho văn phòng phẩm', fields: [
      { name: 'Tên hàng', type: 'text', required: true }, { name: 'Số lượng', type: 'number', required: false }, { name: 'Ngày kiểm kê', type: 'date', required: false }] },
    { id: uuid(104), owner, readers: ['ctsv'], editor: null, parent: null, revision: 1, name: 'Chìa khóa phòng cũ', retired_at: '2026-11-02T02:00:00Z', fields: [{ name: 'Phòng', type: 'text', required: true }] })
  rows.set(uuid(101), Array.from({ length: 60 }, (_, i) => ({ id: uuid(1000 + i), code: 'TB-' + String(i + 1).padStart(3, '0'), linked: null, retirement_reason: i === 4 ? 'Hỏng động cơ, chi phí sửa cao hơn mua mới' : null,
    fields: [things[i % 5]!, i % 7 === 6 ? '' : 'ctsv', day(i < 4 ? i * 3 - 9 : i === 6 ? -2 : i * 4), i % 4 ? 1_250_000 * (i + 1) : '', i % 6 ? '' : 'Mượn từ phòng khác, cần trả lại khi có yêu cầu. '.repeat(i ? 1 : 6).trim(), i === 4 ? lifecycle.pending : i > 55 ? lifecycle.retired : lifecycle.active] })))
  rows.set(uuid(102), [{ id: uuid(2000), code: 'SC-01', linked: uuid(1001), fields: ['Thay bóng đèn', 'Đã xác nhận', day(-40)] }])
  rows.set(uuid(103), [{ id: uuid(3000), code: 'NCC-01', linked: null, fields: ['Công ty Minh Phát', '0901234567'] }])
  rows.set(uuid(104), [{ id: uuid(4000), code: 'P1', linked: null, fields: ['Phòng 101'] }])
  rows.set(uuid(105), [['VPP-01', 'Giấy in A4 (ram)', 1250, day(-14)], ['VPP-02', 'Mực in Canon 303', 12, day(-4)], ['VPP-03', 'Bìa còng 7 phân', 48, day(60)]].map(([code, ...fields], i) => ({ id: uuid(5000 + i), code: String(code), linked: null, fields })))
  memory.used.add(uuid(1000))
  memory.inspection(books[0]!, undefined, { config: { due: 2, before: 7, team: 1, api: null, webhook: null, plugin: null, data: true, workflow: true, schedule: { time: '08:00', zone: 'Asia/Ho_Chi_Minh' } } })
  memory.sweep(books[0]!, 'schedule')
  open.set(uuid(101), workflows())
}
// As server/registers/routes.ts finds the registers beside a request, sent by somebody of the units above.
export async function unitRegistersMock(sender: unknown, id: string, roles: string[]): Promise<UnitRegisters> {
  const open = await registerMock('/registers', true, undefined, id, roles) as Summary[], unit = UNITS.find((u) => u.id === STAFF[String(sender)])
  const registers = open.filter((b) => !b.retired && unit && books.some((x) => x.id === b.id && (x.unit === unit.id || x.owner === 'tp.' + unit.id))).map(({ id, name }) => ({ id, name }))
  return registers.length ? { unit: unit!.name, registers } : { unit: null, registers: [] }
}
export function registerMock(route: string, get: boolean, body: unknown, id: string, roles: string[], query = ''): unknown {
  const asked = new URLSearchParams(location.search), who: Actor = { id, username: id, roles, unit: STAFF[id] ?? null, heads: roles.includes('quan-tri-quy-trinh') ? undefined : UNITS.filter((u) => u.head && roles.includes(u.head)) }, manager = roles.includes('quan-tri-quy-trinh')
  const wanted = Number(asked.get('so-luong'))
  if (wanted && !books.length) seed(wanted, id)
  if (asked.get('so') === 'mau' && !books.length) seedUsed(id, manager)
  if (asked.has('retirement') && !books.length) {
    books.push({ id: 'asset-demo', owner: manager ? id : 'asset-owner', readers: [], editor: 'ctsv', parent: null,
      name: 'Thiết bị', revision: 1, fields: [{ name: 'Ghi chú', type: 'text', required: false }, { name: 'Tình trạng', type: 'lifecycle', required: true }] })
    rows.set('asset-demo', [{ id: 'asset-1', code: 'TB-01', linked: null, fields: ['Máy in', manager ? lifecycle.pending : lifecycle.active], retirement_reason: manager ? 'Hỏng động cơ' : null }])
    open.set('asset-demo', workflows())
  }
  if (route === '/registers/notices') return memory.notices(who)
  const [, , bookId, part, item, last] = route.split('/')
  const book = books.find((b) => b.id === bookId)
  if (book && part && access(book, who)) {
    if (last === 'cases') return { cases: [uuid(1000), 'asset-1'].includes(item!) && !asked.has('chuaCo') ? cases : [], more: false }
    if (last === 'checked') return memory.checked(book.id, item!, body as { due: string; next: string }, who)
    if (part === 'history') return memory.history(book.id, who, new URLSearchParams(query).get('row'))
    if (part === 'match') return []
    if (part === 'workflows') {
      if (get) return open.get(book.id) ?? []
      open.set(book.id, (open.get(book.id) ?? []).filter((w) => w.key !== decodeURIComponent(item!)))
      return { withdrawn: true }
    }
    if (part === 'inspection' && book.owner === id) return memory.inspection(book, item, get ? undefined : body as Parameters<typeof memory.inspection>[2])
  }
  return memory.ask(who, bookId, get ? undefined : body ?? {})
}

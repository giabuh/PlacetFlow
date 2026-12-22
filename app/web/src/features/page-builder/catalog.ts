// SPDX-License-Identifier: Apache-2.0
// What the builder knows about each block type: where it may go and which settings it has. The library and the inspector are
// both generated from this table, so a new block type is one entry here.
import { t } from '../../core/terms.ts'
import { containers, LIMITS, type Block, type BlockType, type PageKind } from '../../../../server/studio/workspace.ts'
import type { Refusal } from './ops.ts'

export type Setting = 'title' | 'text' | 'fields' | 'view' | 'scope' | 'stages' | 'by' | 'sum' | 'register' | 'action' | 'tone'
type Entry = { name: string; hint: string; group: Group; on: readonly PageKind[]; settings: Setting[]; start?: Partial<Block> }
export const groups = ['Bố cục', 'Nội dung', 'Dữ liệu', 'Thao tác', 'Biểu mẫu'] as const
export type Group = typeof groups[number]

const ANY: PageKind[] = ['home', 'create', 'record', 'step', 'custom']
const LISTS: PageKind[] = ['home', 'custom']
// Pages that show one open case.
export const CASE: PageKind[] = ['record', 'step']

// These draw a heading of their own when none is set.
export const titled = (type: BlockType) => !['heading', 'text', 'section', 'tabs', 'button'].includes(type)

// A function, not a constant: the organization's words are only known after start-up.
export const catalog = (): Record<BlockType, Entry> => ({
  section: { name: 'Nhóm', hint: 'Gom các khối dưới một tiêu đề', group: 'Bố cục', on: ANY, settings: ['title', 'text', 'tone'] },
  columns: { name: 'Cột', hint: 'Xếp các khối cạnh nhau', group: 'Bố cục', on: ANY, settings: [] },
  tabs: { name: 'Thẻ chuyển', hint: 'Mỗi khối bên trong là một thẻ', group: 'Bố cục', on: ANY, settings: ['title'] },
  divider: { name: 'Đường chia', hint: 'Tách hai phần của trang', group: 'Bố cục', on: ANY, settings: [] },
  heading: { name: 'Tiêu đề', hint: 'Tên của một phần trang', group: 'Nội dung', on: ANY, settings: ['title', 'text', 'tone'], start: { title: 'Tiêu đề mới' } },
  text: { name: 'Đoạn chữ', hint: 'Hướng dẫn hoặc thông báo', group: 'Nội dung', on: ANY, settings: ['title', 'text', 'tone'], start: { text: 'Nội dung mới' } },
  stats: { name: 'Số liệu', hint: 'Đang chờ, đang làm, đã xong, hoặc một tổng', group: 'Dữ liệu', on: LISTS, settings: ['title', 'sum', 'stages', 'tone'] },
  chart: { name: 'Biểu đồ', hint: 'So sánh theo bước, tháng hoặc trường', group: 'Dữ liệu', on: LISTS, settings: ['title', 'by', 'sum', 'scope', 'stages'], start: { measure: { by: 'stage' } } },
  tasks: { name: 'Việc cần làm', hint: 'Việc đang chờ người xem', group: 'Dữ liệu', on: LISTS, settings: ['title', 'stages'] },
  records: { name: `Danh sách ${t('hoSo')}`, hint: 'Danh sách, bảng, bảng cột hoặc lịch', group: 'Dữ liệu', on: LISTS, settings: ['title', 'view', 'scope', 'stages', 'fields'], start: { view: 'list', scope: 'all' } },
  register: { name: 'Sổ dữ liệu', hint: 'Các dòng của một sổ dùng chung', group: 'Dữ liệu', on: ANY, settings: ['title', 'register'] },
  summary: { name: 'Thông tin đã có', hint: 'Những gì các bước trước đã nhập', group: 'Dữ liệu', on: CASE, settings: ['title', 'fields'] },
  history: { name: 'Lịch sử xử lý', hint: 'Các bước đã qua và người làm', group: 'Dữ liệu', on: CASE, settings: ['title'] },
  button: { name: 'Nút', hint: `Mở trang hoặc bắt đầu ${t('quyTrinh')}`, group: 'Thao tác', on: ANY, settings: ['title', 'action', 'text', 'tone'], start: { title: 'Tạo mới', action: { kind: 'create' } } },
  links: { name: 'Lối đi nhanh', hint: 'Liên kết tới các trang của ứng dụng', group: 'Thao tác', on: ANY, settings: ['title'] },
  form: { name: 'Biểu mẫu', hint: 'Các mục người dùng điền ở trang này', group: 'Biểu mẫu', on: ['create', 'step'], settings: ['title', 'text', 'fields'] },
})
export const isContainer = (type: BlockType) => containers.includes(type)
export const allowedOn = (type: BlockType, kind: PageKind) => catalog()[type].on.includes(kind)
export const nameOf = (b: Pick<Block, 'type' | 'title'>) => catalog()[b.type].name + (b.title ? ` “${b.title}”` : '')
export const kindName = (kind: PageKind) => ({ home: 'Trang đầu', create: 'Trang tạo mới', record: `Trang xem ${t('hoSo')}`, step: 'Trang của một bước', custom: 'Trang thêm riêng' })[kind]
export const deviceName = { desktop: 'Máy tính', tablet: 'Máy tính bảng', phone: 'Điện thoại' }

export const refusalText = (reason: Refusal): string => ({
  'not-found': 'Khối hoặc trang này không còn. Chọn lại rồi thử tiếp.',
  'not-container': 'Chỉ đặt được khối vào Nhóm, Cột hoặc Thẻ chuyển.',
  'wrong-page': 'Khối này không dùng được ở loại trang đang mở.',
  'one-form': 'Mỗi trang chỉ có một biểu mẫu.',
  'too-many-blocks': `Mỗi trang chứa tối đa ${LIMITS.blocks} khối. Xóa bớt khối hoặc thêm một trang mới.`,
  'too-deep': `Các khối lồng nhau tối đa ${LIMITS.depth} lớp. Đặt khối ra lớp ngoài.`,
  'inside-itself': 'Không thể đặt một khối vào bên trong chính nó.',
  'too-many-pages': `Ứng dụng lưu tối đa ${LIMITS.pages} trang đã chỉnh. Xóa bớt trang hoặc dùng lại bản tự sinh.`,
  'too-many-links': `Ứng dụng liên kết tối đa 10 sổ dữ liệu và 10 ${t('quyTrinh')}.`,
  generated: `Trang này do ${t('quyTrinh')} tạo ra nên không xóa được.`,
  expression: 'Chữ không được chứa ký hiệu ${ hoặc #{. Bỏ ký hiệu đó rồi nhập lại.',
  invalid: 'Giá trị này không lưu được. Tên không để trống và dài tối đa 60 ký tự.',
})[reason]

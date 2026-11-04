// SPDX-License-Identifier: Apache-2.0
// Pages of the app, how the sidebar groups them for the signed-in user, and which item each route lights up.

import { t, T } from '../terms.js'

// A function, not a constant: the words are known only after main.js has read /api/config.
export const pages = () => ({
  overview: { title: 'Tổng quan', desc: 'Số liệu và việc nổi bật theo vai trò của bạn.', icon: '⌂' },
  catalog: { title: `Danh mục ${t('quyTrinh')}`, desc: `Các ${t('quyTrinh')} bạn được gửi, nhóm theo ${t('phongBan')}.`, icon: '▦' },
  new: { title: `Tạo ${t('deNghi')}`, desc: `Chọn ${t('quyTrinh')}, điền biểu mẫu và kiểm tra trước khi gửi.`, icon: '＋' },
  mine: { title: `${T('deNghi')} của tôi`, desc: `Theo dõi trạng thái và bổ sung ${t('hoSo')} khi được yêu cầu.`, icon: '↗' },
  track: { title: `Theo dõi ${t('hoSo')}`, desc: 'Các bước đã qua, bước hiện tại và bước còn lại.', icon: '↗' },
  tasks: { title: T('hopViec'), desc: `${T('hoSo')} đang chờ bạn duyệt hoặc bổ sung.`, icon: '✓' },
  docs: { title: T('vanBan'), desc: `${T('vanBan')} đã cấp: tải bản PDF, thu hồi khi cần.`, icon: '▤' },
  insights: { title: 'Vướng mắc', desc: `Những điểm ${t('hoSo')} thường phải bổ sung hoặc bị từ chối.`, icon: '◉' },
  settings: { title: 'Cài đặt', desc: 'Tên tổ chức và các từ ngữ dùng trên giao diện.', icon: '⚙' },
  admin: { title: `Quản lý ${t('quyTrinh')}`, desc: `Triển khai ${t('quyTrinh')} mới và xem các ${t('quyTrinh')} đang chạy.`, icon: '⚙' },
  users: { title: 'Người dùng', desc: 'Tài khoản, vai trò và trạng thái đăng nhập.', icon: '◎' },
  units: { title: T('donVi'), desc: `Các ${t('donVi')}, ${t('nguoiDuyet')} và số người.`, icon: '▣' },
  roles: { title: 'Vai trò', desc: 'Nhóm duyệt và tên hiển thị của vai trò.', icon: '◇' },
  system: { title: 'Trạng thái hệ thống', desc: 'Sức khỏe các dịch vụ lõi, đo lúc bạn mở trang.', icon: '◈' },
  designer: { title: `Thiết kế ${t('quyTrinh')}`, desc: `Điền biểu mẫu 6 bước, chạy thử rồi triển khai ${t('quyTrinh')} mà không cần viết tệp.`, icon: '✎' },
})

const WORKSPACE = 'Không gian'
const MANAGE = 'Quản lý'
const START = 'start:'
// The title of a process ({ key, name }): a BPMN without a name is shown by its key, never as a blank title.
export const processTitle = (p) => p?.name || p?.key || ''

const item = (id, extra = {}) => { const page = pages()[id]; return { id, title: page.title, icon: page.icon, ...extra } }

export function navGroups({ roles, taskCount, hasInsights, processes = [] }) {
  const workspace = ['overview', 'mine', 'tasks', 'docs'].map((id) => item(id, id === 'tasks' && taskCount > 0 ? { count: taskCount } : {}))
  const starts = processes.map((p) => ({ id: START + p.key, title: processTitle(p), icon: '◦' }))
  const manage = [hasInsights && item('insights'), roles.includes('quan-tri-quy-trinh') && item('admin'), roles.includes('ban-giam-doc') && item('settings'), ...(roles.includes('quan-tri-he-thong') ? ['users', 'units', 'roles', 'system'].map((id) => item(id)) : [])].filter(Boolean)
  return [
    { label: WORKSPACE, items: workspace },
    ...(starts.length ? [{ label: T('quyTrinh'), items: [...starts, { id: 'catalog', title: `Tất cả ${t('quyTrinh')}`, icon: pages().catalog.icon }] }] : []),
    ...(manage.length ? [{ label: MANAGE, items: manage }] : []),
  ]
}

// The page (key of pages()) a route shows: a task is a page of the inbox, a started process a new request.
export const pageOf = (route) => ({ task: 'tasks', start: 'new', designerOpen: 'designer' })[route.name] ?? route.name

// The sidebar item a route lights up.
export function itemOf(route) {
  if (route.name === 'start') return START + route.params.key
  return ({ task: 'tasks', track: 'mine', designer: 'admin', designerOpen: 'admin' })[route.name] ?? route.name
}

// The route a sidebar item opens: { name, params } for routeOf.
export function routeOfItem(id) {
  if (id.startsWith(START)) return { name: 'start', params: { key: id.slice(START.length) } }
  return { name: id, params: {} }
}

// "Group / page"; on a task, a started process or a tracked request, `extra` (its name) replaces the group.
export function crumbOf(route, extra) {
  const page = pages()[pageOf(route)].title
  if (route.name === 'start') return `${T('quyTrinh')} / ${extra || page}`
  if (route.name === 'catalog') return `${T('quyTrinh')} / ${page}`
  if (route.name === 'track') return `${pages().mine.title} / ${extra || page}`
  if (route.name === 'task' && extra) return `${page} / ${extra}`
  return `${['insights', 'admin', 'settings', 'users', 'units', 'roles', 'system', 'designer', 'designerOpen'].includes(route.name) ? MANAGE : WORKSPACE} / ${page}`
}

// Roles Keycloak gives every account: never shown as the user's unit.
const BUILT_IN = (r) => r.startsWith('default-roles-') || r === 'offline_access' || r === 'uma_authorization'

// The unit line under the logo: the label of a role the user holds, preferring one that belongs to an office (its
// /api/roles row has a phong_ban: tp.hcth reads "Trưởng phòng …", not "Nhân viên"), then the first in
// /api/roles order (by code). Until the list has loaded (null) nothing; a held role the list does not know shows its
// code, Keycloak built-ins never.
export function roleLabel(roles, catalog) {
  if (!catalog) return ''
  const own = roles.filter((r) => !BUILT_IN(r))
  const held = catalog.filter((c) => own.includes(c.ma))
  const known = held.find((c) => String(c.phong_ban ?? '').trim()) ?? held[0]
  return known ? known.ten || known.ma : own[0] ?? ''
}

// The label of one role code from /api/roles (api.vai_tro): its `ten`, or the code itself when the list does not know it
// or gives no label. Callers wait for the list (null while loading) so codes do not flash before their labels.
export function roleName(code, catalog) {
  return catalog?.find((c) => c.ma === code)?.ten || code
}

export function initials(name) {
  const words = String(name ?? '').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return '?'
  return (words.length > 1 ? words[0][0] + words.at(-1)[0] : words[0][0]).toUpperCase()
}

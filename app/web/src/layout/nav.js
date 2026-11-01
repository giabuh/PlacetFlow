// SPDX-License-Identifier: Apache-2.0
// Pages of the app, how the sidebar groups them for the signed-in user, and which item each route lights up.

export const PAGES = {
  overview: { title: 'Tổng quan', desc: 'Số liệu và việc nổi bật theo vai trò của bạn.', icon: '⌂' },
  catalog: { title: 'Danh mục quy trình', desc: 'Các quy trình bạn được gửi, nhóm theo phòng ban.', icon: '▦' },
  new: { title: 'Tạo đề nghị', desc: 'Chọn quy trình, điền biểu mẫu và kiểm tra trước khi gửi.', icon: '＋' },
  mine: { title: 'Đề nghị của tôi', desc: 'Theo dõi trạng thái và bổ sung hồ sơ khi được yêu cầu.', icon: '↗' },
  track: { title: 'Theo dõi hồ sơ', desc: 'Các bước đã qua, bước hiện tại và bước còn lại.', icon: '↗' },
  tasks: { title: 'Hộp việc', desc: 'Hồ sơ đang chờ bạn duyệt hoặc bổ sung.', icon: '✓' },
  docs: { title: 'Văn bản', desc: 'Văn bản đã cấp: tải bản PDF, thu hồi khi cần.', icon: '▤' },
  insights: { title: 'Vướng mắc', desc: 'Những điểm hồ sơ thường phải bổ sung hoặc bị từ chối.', icon: '◉' },
  admin: { title: 'Quản lý quy trình', desc: 'Triển khai quy trình mới và xem các quy trình đang chạy.', icon: '⚙' },
}

const WORKSPACE = 'Không gian'
const PROCESS = 'Quy trình'
const MANAGE = 'Quản lý'
const START = 'start:'
// The title of a process ({ key, name }): a BPMN without a name is shown by its key, never as a blank title.
export const processTitle = (p) => p?.name || p?.key || ''

const item = (id, extra = {}) => ({ id, title: PAGES[id].title, icon: PAGES[id].icon, ...extra })

export function navGroups({ roles, taskCount, hasInsights, processes = [] }) {
  const workspace = ['overview', 'mine', 'tasks', 'docs'].map((id) => item(id, id === 'tasks' && taskCount > 0 ? { count: taskCount } : {}))
  const starts = processes.map((p) => ({ id: START + p.key, title: processTitle(p), icon: '◦' }))
  const manage = [hasInsights && item('insights'), roles.includes('quan-tri-quy-trinh') && item('admin')].filter(Boolean)
  return [
    { label: WORKSPACE, items: workspace },
    ...(starts.length ? [{ label: PROCESS, items: [...starts, { id: 'catalog', title: 'Tất cả quy trình', icon: PAGES.catalog.icon }] }] : []),
    ...(manage.length ? [{ label: MANAGE, items: manage }] : []),
  ]
}

// The page (key of PAGES) a route shows: a task is a page of the inbox, a started process a new request.
export const pageOf = (route) => ({ task: 'tasks', start: 'new' })[route.name] ?? route.name

// The sidebar item a route lights up.
export function itemOf(route) {
  if (route.name === 'start') return START + route.params.key
  return ({ task: 'tasks', track: 'mine' })[route.name] ?? route.name
}

// The route a sidebar item opens: { name, params } for routeOf.
export function routeOfItem(id) {
  if (id.startsWith(START)) return { name: 'start', params: { key: id.slice(START.length) } }
  return { name: id, params: {} }
}

// "Group / page"; on a task, a started process or a tracked request, `extra` (its name) replaces the group.
export function crumbOf(route, extra) {
  const page = PAGES[pageOf(route)].title
  if (route.name === 'start') return `${PROCESS} / ${extra || page}`
  if (route.name === 'catalog') return `${PROCESS} / ${page}`
  if (route.name === 'track') return `${PAGES.mine.title} / ${extra || page}`
  if (route.name === 'task' && extra) return `${page} / ${extra}`
  return `${['insights', 'admin'].includes(route.name) ? MANAGE : WORKSPACE} / ${page}`
}

// Roles Keycloak gives every account: never shown as the user's unit.
const BUILT_IN = (r) => r.startsWith('default-roles-') || r === 'offline_access' || r === 'uma_authorization'

// The unit line under the logo: the label of a role the user holds, preferring one that belongs to an office (its
// /api/roles row has a phong_ban: tp.hcth reads "Trưởng phòng …", not "Nhân viên gửi tờ trình"), then the first in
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

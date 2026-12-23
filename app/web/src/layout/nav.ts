// SPDX-License-Identifier: Apache-2.0
// Pages of the app, how the sidebar groups them for the signed-in user, and which item each route lights up.

import type { WorkspaceSummary } from '../../../server/workspaces/types.ts'
import { t, T } from '../core/terms.ts'

export type PageMeta = { title: string; desc: string; alias?: string }
export type RoleCatalogItem = { ma: string; ten?: string; phong_ban?: string | null }
export type NavProcess = { key?: string; name?: string | null }
export type NavContext = {
  registers?: boolean
  studioCount?: number
  apps?: WorkspaceSummary[] // GET /api/workspaces: what the viewer may open
  roles: string[]
  reviewer?: boolean
  works?: boolean // holds a step to fill in or decide, whatever the roles say
  taskCount?: number
  hasInsights?: boolean
  processes?: NavProcess[]
  processesFailed?: boolean // the catalog stays in reach and says so itself
  lienThong?: boolean
  hangCho?: number // people waiting in the user's lines; left out when the user has none (GET /api/hang-cho)
  capPhat?: boolean
  hoiDap?: boolean
}
export type NavItem = { id: string; title: string; icon: string; letters?: string; count?: number; sub?: string }
export type NavGroup = { label: string; items: NavItem[]; fold?: boolean }
export type ShellUser = { name: string; username?: string }

// A function, not a constant: the words are known only after main.ts has read /api/config.
// reviewer: canReview of the signed-in user; left out, the inbox keeps its reviewers' name.
export const pages = (reviewer = true): Record<PageKey, PageMeta> => ({
  overview: { title: 'Tổng quan', desc: 'Số liệu và việc nổi bật theo vai trò của bạn.' },
  catalog: { title: `Danh mục ${t('quyTrinh')}`, desc: `Các ${t('quyTrinh')} bạn được gửi, nhóm theo ${t('phongBan')}.` },
  new: { title: `Tạo ${t('deNghi')}`, desc: `Chọn ${t('quyTrinh')}, điền biểu mẫu và kiểm tra trước khi gửi.` },
  registers: { title: 'Sổ dữ liệu', desc: 'Tra cứu, nhập bảng tính và cập nhật từng dòng theo quyền của bạn.' },
  mine: { title: `${T('deNghi')} của tôi`, desc: `Theo dõi trạng thái và bổ sung ${t('hoSo')} khi được yêu cầu.` },
  track: { title: `Theo dõi ${t('hoSo')}`, desc: 'Các bước đã qua, bước hiện tại và bước còn lại.' },
  workbench: { title: 'Việc theo ' + t('quyTrinh'), desc: '' },
  tasks: { title: tasksTitle(reviewer), desc: reviewer ? `${T('hoSo')} đang chờ bạn điền thông tin, duyệt hoặc bổ sung.` : `Các ${t('hoSo')} của bạn đang chờ bạn bổ sung thông tin.` },
  hangCho: { title: 'Gọi số', desc: `Gọi người tiếp theo trong hàng chờ đến ${t('quay')} của bạn.` },
  docs: { title: T('vanBan'), desc: `${T('vanBan')} đã cấp: tải bản PDF, thu hồi khi cần.` },
  operations: { title: 'Vận hành', desc: `${T('hoSo')} đang ở bước nào, ${t('hoSo')} nào chờ quá lâu.` },
  lienThong: { title: 'Bản đồ liên thông', desc: `Dữ liệu của các ${t('phongBan')} nối với nhau ở đâu, và việc xác nhận nào đang chờ.` },
  hoiDap: { title: 'Hỏi đáp', desc: `Hỏi bằng lời thường về chi tiêu, ngân sách và các ${t('deNghi')}; câu trả lời dẫn về dữ liệu gốc.` },
  baiHoc: { title: 'Bài học', desc: `Lý do ${t('hoSo')} bị trả về lặp lại nhiều lần, và luật có thể rút ra từ đó.` },
  hopDen: { title: 'Hộp đen quyết định', desc: `Mỗi quyết định duyệt, từ chối hay yêu cầu bổ sung được niêm phong cùng tác động lúc đó, để kiểm tra lại về sau.` },
  theoNgay: { title: 'Tổ chức theo ngày', desc: `Xem ${t('donVi')}, người đứng đầu, hạn mức và số liệu chi tiêu như tại một ngày trong quá khứ.` },
  banSao: { title: 'Bản sao số', desc: 'Toàn cảnh tổ chức như đồ thị tri thức đang giữ: tìm, mở từng mục, xem như tại một ngày và xuất theo chuẩn mở.' },
  thietBi: { title: 'Thiết bị · Bản sao số', desc: `Số liệu cảm biến trực tiếp của từng thiết bị, ngưỡng của mỗi chỉ số và ${t('deNghi')} được mở khi vượt ngưỡng.` },
  xemTep: { title: 'Xem tệp dữ liệu liên kết', desc: 'Mở tệp JSON-LD hoặc NGSI-LD ngay trong trình duyệt: kiểm tra tệp, xem từng mục và các liên kết của nó.' },
  // alias: the page's older name, still found by the quick search.
  quyChe: { title: 'Quy chế', desc: `Quy chế nội bộ tách thành các Điều, điều nào đã có luật thực thi và phiên bản mới ảnh hưởng ${t('quyTrinh')} nào.` },
  thayDoi: { title: 'Tác động thay đổi', desc: `Một thay đổi của ${t('quyTrinh')} chạm bước, luật, quy chế và ${t('hoSo')} đang chạy nào; đường đi thực tế so với thiết kế.` },
  insights: { title: 'Vướng mắc', desc: `Lý do ${t('hoSo')} bị trả về hoặc từ chối lặp lại nhiều lần, và luật có thể rút ra từ đó.` },
  xacNhan: { title: 'Xác nhận việc trợ lý AI chuẩn bị', desc: 'Xem việc trợ lý AI bên ngoài đã chuẩn bị, rồi xác nhận hoặc bỏ.' },
  ketNoiAI: { title: 'Kết nối trợ lý AI', desc: 'Dùng PlacetFlow từ Claude hoặc ChatGPT bằng tài khoản của bạn.' },
  settings: { title: 'Cài đặt', desc: 'Tên tổ chức, từ ngữ dùng trên giao diện và cài gói ngành.' },
  admin: { title: `Quản lý ${t('quyTrinh')}`, desc: `Tạo ${t('quyTrinh')} trên khung vẽ, sửa ${t('quyTrinh')} đã có và theo dõi tình trạng các ${t('quyTrinh')} đang chạy.` },
  users: { title: 'Người dùng', desc: 'Tài khoản, vai trò và trạng thái đăng nhập.' },
  units: { title: T('donVi'), desc: `Các ${t('donVi')}, ${t('nguoiDuyet')} và số người.` },
  account: { title: 'Tài khoản và mật khẩu', desc: 'Đổi mật khẩu, đăng ký vân tay hoặc khuôn mặt để xác nhận.', alias: 'Passkey của tôi' },
  plugins: { title: 'Plugin', desc: 'Cài, bật, tắt plugin và cấp secret cho dịch vụ plugin.' },
  roles: { title: 'Vai trò', desc: 'Nhóm duyệt và tên hiển thị của vai trò.' },
  system: { title: 'Trạng thái hệ thống', desc: 'Sức khỏe các dịch vụ lõi, đo lúc bạn mở trang.' },
  canvas: { title: `Khung vẽ ${t('quyTrinh')}`, desc: `Vẽ và sửa ${t('quyTrinh')} bằng các khối.` },
  app: { title: 'Ứng dụng', desc: '' },
  home: { title: 'Ứng dụng', desc: 'Các ứng dụng dùng chung một lần đăng nhập.' },
})

export type PageKey =
  | 'overview' | 'catalog' | 'new' | 'mine' | 'track' | 'tasks' | 'workbench' | 'hangCho' | 'docs'
  | 'operations' | 'lienThong' | 'hoiDap' | 'baiHoc' | 'hopDen' | 'theoNgay'
  | 'banSao' | 'thietBi' | 'xemTep' | 'quyChe' | 'thayDoi' | 'insights' | 'xacNhan'
  | 'ketNoiAI' | 'settings' | 'admin' | 'users' | 'units' | 'account'
  | 'registers' | 'plugins' | 'roles' | 'system' | 'canvas' | 'home' | 'app'

export type HubId = 'admin' | 'operations' | 'banSao' | 'users'
export type HubConfig = { title: string; crumb?: string; tabs: [PageKey, string][] }
export type TabItem = { id: PageKey; title: string }
export type HubTabs = { hub: HubId; title: string; tabs: TabItem[] }

// Sidebar groups (Giao diện V2): daily work, designing and running processes, system administration.
export const WORK = 'Công việc'
export const DESIGN = 'Thiết kế & vận hành'
export const SYSTEM = 'Quản trị'
export const SUPPLEMENT_TITLE = 'Cần bổ sung'
export const APPS = 'Ứng dụng'
const START = 'start:'
const APP = 'app:'
const inApp = (name: string): boolean => name === 'app' || name === 'appPage' || name === 'appCase'
// The title of a process ({ key, name }): a BPMN without a name is shown by its key, never as a blank title.
export const processTitle = (p: NavProcess | null | undefined): string => p?.name || p?.key || ''

// Whether the user reviews anything: a role with a department (api.vai_tro.phong_ban, as /api/roles lists them) is a
// reviewing group, the rule the chat channels follow, so an organization's own roles need no list in the code. Someone
// with none only gets their own supplement steps. Until the role list loads, everyone keeps the inbox name.
export function canReview(roles: string[], catalog: RoleCatalogItem[] | null | undefined): boolean {
  if (!catalog?.length) return true
  const reviewing = new Set(catalog.filter((r) => r.phong_ban).map((r) => r.ma))
  return roles.some((r) => reviewing.has(r))
}
// Whether the inbox is for work, or only for what was sent back to its sender.
export const inboxOf = ({ reviewer, works }: Pick<NavContext, 'reviewer' | 'works'>): boolean | undefined => works || reviewer
export const tasksTitle = (reviewer = true): string => (reviewer ? T('hopViec') : SUPPLEMENT_TITLE)

// Lucide icon name of each sidebar item (drawn by NavIcon.vue).
const ICON: Partial<Record<PageKey, string>> = { registers: 'table', overview: 'layout-dashboard', tasks: 'inbox', hangCho: 'megaphone', catalog: 'library-big', mine: 'file-text', docs: 'file-check-2', admin: 'workflow', operations: 'activity', insights: 'chart-column', settings: 'settings-2', users: 'user-cog', units: 'building-2', roles: 'key-round', system: 'heart-pulse', plugins: 'puzzle', lienThong: 'network', hopDen: 'shield-check', theoNgay: 'history', banSao: 'waypoints', quyChe: 'scroll-text', hoiDap: 'message-circle-question', baiHoc: 'lightbulb', thayDoi: 'git-compare' }
const item = (id: PageKey, extra: Partial<NavItem> = {}, reviewer?: boolean): NavItem => ({ id, title: pages(reviewer)[id].title, icon: ICON[id]!, ...extra })
const withCount = (id: PageKey, n: number | undefined, reviewer?: boolean): NavItem => item(id, (n as number) > 0 ? { count: n } : {}, reviewer)

// Hubs: one sidebar item that groups several pages as tabs (PageTabs.vue). The hub id is also its first tab's route.
// A function, like pages(): the dictionary words are known only after main.ts has read /api/config.
export const hubs = (): Record<HubId, HubConfig> => ({
  admin: { title: pages().admin.title, tabs: [['admin', T('quyTrinh')], ['quyChe', 'Quy chế']] },
  operations: { title: pages().operations.title, tabs: [['operations', `${T('hoSo')} đang chạy`], ['insights', 'Vướng mắc']] },
  banSao: { title: 'Đồ thị tổ chức', tabs: [['banSao', 'Toàn cảnh'], ['lienThong', 'Liên thông dữ liệu'], ['xemTep', 'Xem tệp']] },
  users: { title: pages().users.title, crumb: 'Quản trị', tabs: [['users', 'Người dùng'], ['roles', 'Vai trò']] },
})
const hubOfRoute = (name: string): HubId | undefined => Object.entries(hubs()).find(([, h]) => h.tabs.some(([id]) => id === name))?.[0] as HubId | undefined

// Whether the sidebar (and a tab strip) offers a page to this user: each page answers one role's question (App.vue's
// route guard asks the same). The overview is for whoever needs the whole picture; a requester's own requests are
// "Đề nghị của tôi". The documents page is for the groups that issue papers (capPhat, GET /api/documents/quyen):
// a holder takes a paper from its tracking page. reviewer is unknown (undefined) until the role list loads.
export function shown(id: string, { roles, reviewer, hasInsights, lienThong = false, capPhat = false }: NavContext): boolean {
  const admin = roles.includes('quan-tri-quy-trinh')
  const board = roles.includes('ban-giam-doc')
  const leaders = board || admin
  switch (id) {
    case 'admin': return admin
    case 'operations': return leaders || !!hasInsights
    // Vướng mắc reads the lessons of a process: its admins act on them, its reviewers read them. #/bai-hoc is the old address.
    case 'insights': case 'baiHoc': return admin || !!hasInsights
    case 'overview': return leaders || reviewer !== false
    case 'docs': return board || capPhat === true
    // The black box answers leaders and process admins only (hop-den-routes.ts).
    case 'hopDen': return leaders
    case 'banSao': case 'xemTep': case 'quyChe': return leaders
    case 'thietBi': return false
    case 'lienThong': return !!lienThong
    case 'settings': return board
    case 'users': case 'units': case 'roles': case 'system': case 'plugins': return roles.includes('quan-tri-he-thong')
    default: return false
  }
}

const shownTabs = (hub: HubId, ctx: NavContext): TabItem[] => hubs()[hub].tabs.filter(([id]) => shown(id, ctx)).map(([id, title]) => ({ id, title }))

// The tab strip of a route: { hub, title, tabs } for a hub member, else null.
export function tabsOf(routeName: string, ctx: NavContext): HubTabs | null {
  const hub = hubOfRoute(routeName)
  return hub ? { hub, title: hubs()[hub].title, tabs: shownTabs(hub, ctx) } : null
}

// The processes the user may start are listed on the catalog page, not one by one in the sidebar; the catalog item
// shows only when there is at least one, with their number. A group with no item the user may open is left out.
// The integration map shows for whoever the BFF lets see it (a unit head too), so App.vue passes its answer as lienThong.
export function navGroups(ctx: NavContext): NavGroup[] {
  const { taskCount, hangCho, processes = [] } = ctx
  const count = processes.length + (ctx.studioCount ?? 0)
  const work = [shown('overview', ctx) && item('overview'), withCount('tasks', taskCount, inboxOf(ctx)), hangCho !== undefined && withCount('hangCho', hangCho), (count > 0 || !!ctx.processesFailed) && withCount('catalog', count), item('mine'), !!ctx.registers && item('registers'), shown('docs', ctx) && item('docs')]
  const hubItem = (hub: HubId): NavItem | false => shownTabs(hub, ctx).length > 0 && { id: hub, title: hubs()[hub].title, icon: ICON[hub]! }
  const design = [hubItem('admin'), hubItem('operations'), hubItem('banSao'), shown('hopDen', ctx) && item('hopDen')]
  // Told apart by their letters: one drawing for all of them would say nothing.
  const apps = (ctx.apps ?? []).map((a): NavItem => ({ id: APP + a.key, title: a.name, icon: 'app-window', letters: initials(a.name), ...(a.waiting > 0 && { count: a.waiting }) }))
  const system = [hubItem('users'), ...(['units', 'system', 'plugins', 'settings'] as PageKey[]).filter((id) => shown(id, ctx)).map((id) => item(id))]
  return ([[WORK, work], [APPS, apps], [design[0] ? DESIGN : 'Theo dõi', design], [SYSTEM, system]] as [string, (NavItem | false | 0)[]][])
    .map(([label, items]) => ({ label, items: items.filter(Boolean) as NavItem[], ...(label === APPS && { fold: true }) }))
    .filter((g) => g.items.length)
}

// A long group shows its first items and the open one; `more` is how many it leaves out.
const FOLD = 6
export function foldItems(items: NavItem[], current: string | undefined, open: boolean): { shown: NavItem[]; more: number } {
  if (open || items.length <= FOLD + 1) return { shown: items, more: 0 }
  const shown = items.filter((i, at) => at < FOLD || i.id === current)
  return { shown, more: items.length - shown.length }
}

// Quick search lists a hub by its tabs ("Hub · Tab"), so no id appears twice and a hub never opens a tab the user lacks.
export function searchItems(ctx: NavContext): NavItem[] {
  const map = pages(inboxOf(ctx))
  return navGroups(ctx).flatMap((g) => g.items).flatMap((i) => ((hubs() as Partial<Record<string, HubConfig>>)[i.id]
    ? shownTabs(i.id as HubId, ctx).map((x) => ({ id: x.id, title: `${i.title} · ${x.title}`, icon: i.icon, ...((map[x.id].title !== x.title || map[x.id].alias) && { sub: map[x.id].title !== x.title ? map[x.id].title : map[x.id].alias }) }))
    : [i]))
}

// The page (key of pages()) a route shows: a task is a page of the inbox, a started process a new request.
export const pageOf = (route: { name: string }): PageKey => (({ appPage: 'app', appCase: 'app', task: 'tasks', start: 'new', canvasOpen: 'canvas', hopDenChiTiet: 'hopDen', trinhDien: 'banSao', laySo: 'catalog' }) as Record<string, PageKey>)[route.name] ?? route.name as PageKey

// The sidebar item a route lights up.
export function itemOf(route: { name: string; params?: Record<string, string> }): string {
  if (inApp(route.name)) return APP + route.params?.key
  return (({ workbench: 'tasks', start: 'catalog', new: 'catalog', task: 'tasks', track: 'mine', canvas: 'admin', canvasOpen: 'admin', hopDenChiTiet: 'hopDen', trinhDien: 'banSao', baiHoc: 'operations', theoNgay: 'banSao', hoiDap: 'overview', thayDoi: 'admin', laySo: 'catalog' }) as Record<string, string>)[route.name] ?? hubOfRoute(route.name) ?? route.name
}

// The route a sidebar item opens: { name, params } for routeOf.
// A hub opens its first shown tab (ctx as navGroups takes it).
export function routeOfItem(id: string, ctx?: NavContext): { name: string; params: Record<string, string> } {
  if ((hubs() as Partial<Record<string, HubConfig>>)[id] && ctx) return { name: shownTabs(id as HubId, ctx)[0]?.id ?? id, params: {} }
  if (id.startsWith(APP)) return { name: 'app', params: { key: id.slice(APP.length) } }
  if (id.startsWith(START)) return { name: 'start', params: { key: id.slice(START.length) } }
  return { name: id, params: {} }
}

// "Group / page"; on a task, a started process or a tracked request, `extra` (its name) replaces the group.
const GROUP_OF: Record<string, string> = { hopDen: DESIGN, hopDenChiTiet: DESIGN, canvas: DESIGN, canvasOpen: DESIGN, settings: SYSTEM, users: SYSTEM, units: SYSTEM, roles: SYSTEM, system: SYSTEM, plugins: SYSTEM }
export function crumbOf(route: { name: string }, extra?: string, reviewer?: boolean): string {
  const map = pages(reviewer)
  const page = map[pageOf(route)].title
  const hub = hubOfRoute(route.name)
  if (hub) return `${hubs()[hub].crumb ?? hubs()[hub].title} / ${hubs()[hub].tabs.find(([id]) => id === route.name)![1]}`
  if (inApp(route.name)) return extra ? `${APPS} / ${extra}` : APPS
  if (route.name === 'start') return `${map.catalog.title} / ${extra || page}`
  if (route.name === 'track') return `${map.mine.title} / ${extra || page}`
  if (route.name === 'task' && extra) return `${page} / ${extra}`
  return `${GROUP_OF[route.name] ?? WORK} / ${page}`
}

// Roles Keycloak gives every account: never shown as the user's unit.
const BUILT_IN = (r: string): boolean => r.startsWith('default-roles-') || r === 'offline_access' || r === 'uma_authorization'

// The unit line under the logo: the label of a role the user holds, preferring one that belongs to an office (its
// /api/roles row has a phong_ban: tp.hcth reads "Trưởng phòng …", not "Nhân viên"), then the first in
// /api/roles order (by code). Until the list has loaded (null) nothing; a held role the list does not know shows its
// code, Keycloak built-ins never.
export function roleLabel(roles: string[], catalog: RoleCatalogItem[] | null | undefined): string {
  if (!catalog) return ''
  const own = roles.filter((r) => !BUILT_IN(r))
  const held = catalog.filter((c) => own.includes(c.ma))
  const known = held.find((c) => String(c.phong_ban ?? '').trim()) ?? held[0]
  return known ? known.ten || known.ma : own[0] ?? ''
}

// The label of one role code from /api/roles (api.vai_tro): its `ten`, or the code itself when the list does not know it
// or gives no label. Callers wait for the list (null while loading) so codes do not flash before their labels.
export function roleName(code: string, catalog: RoleCatalogItem[] | null | undefined): string {
  return catalog?.find((c) => c.ma === code)?.ten || code
}

export function initials(name: string | null | undefined): string {
  const words = String(name ?? '').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return '?'
  return (words.length > 1 ? words[0][0] + words.at(-1)![0] : words[0][0]).toUpperCase()
}

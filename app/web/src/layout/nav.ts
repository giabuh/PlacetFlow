// SPDX-License-Identifier: Apache-2.0
// Pages of the app, how the sidebar groups them for the signed-in user, and which item each route lights up.

import type { PortalApp } from '../../../server/integrations/types.ts'
import type { WorkspaceSummary } from '../../../server/workspaces/types.ts'
import { t, T } from '../core/terms.ts'
import { routeOf } from '../core/router.ts'

export type PageMeta = { title: string; desc: string; alias?: string; words?: string }
export type RoleCatalogItem = { ma: string; ten?: string; phong_ban?: string | null }
export type NavProcess = { key?: string; name?: string | null }
export type NavContext = {
  registers?: boolean
  studioCount?: number
  apps?: WorkspaceSummary[] // GET /api/workspaces: what the viewer may open
  roles: string[]
  reviewer?: boolean
  taskCount?: number
  hasInsights?: boolean
  processes?: NavProcess[]
  processesFailed?: boolean // the catalog stays in reach and says so itself
  lienThong?: boolean
  hangCho?: number // people waiting in the user's lines; left out when the user has none (GET /api/hang-cho)
  capPhat?: boolean
  thietBi?: boolean // a device sends readings (GET /api/thiet-bi)
  mcp?: boolean // an outside assistant may be connected (GET /api/apps lists the page)
}
export type NavItem = { id: string; title: string; icon: string; href: string; letters?: string; count?: number; sub?: string; words?: string }
export type NavGroup = { id: 'work' | 'apps' | 'manage' | 'system'; label: string; items: NavItem[] }
export type AccountLink = { id: string; label: string; href: string; external?: boolean } // the account menu, above Đăng xuất
export type ShellUser = { name: string; username?: string }

// A function, not a constant: the words are known only after main.ts has read /api/config.
// alias: older names of the page. words: what people call what is done there. The quick search finds it by both and shows neither.
export const pages = (): Record<PageKey, PageMeta> => ({
  overview: { title: 'Tổng quan', desc: 'Việc cần bạn hôm nay, rồi đến số liệu.' },
  catalog: { title: `Tạo ${t('deNghi')}`, desc: 'Bạn muốn gửi gì?', alias: `Danh mục ${t('quyTrinh')}, Gửi ${t('deNghi')}` },
  new: { title: `Tạo ${t('deNghi')}`, desc: '' },
  registers: { title: 'Sổ dữ liệu', desc: 'Bảng thiết bị, tồn kho, hợp đồng: sửa từng dòng, nhắc khi đến ngày.', words: 'Nhắc ngày kiểm tra, Nhắc đến hạn, Lịch bảo trì, Bảo hành, Tồn kho, Danh sách tài sản' },
  mine: { title: `${T('deNghi')} của tôi`, desc: `Theo dõi trạng thái và bổ sung ${t('hoSo')} khi được yêu cầu.`, alias: `Theo dõi ${t('hoSo')}` },
  track: { title: T('deNghi'), desc: '' },
  workbench: { title: T('hopViec'), desc: '' },
  tasks: { title: T('hopViec'), desc: `${T('hoSo')} đang chờ bạn điền thông tin, duyệt hoặc bổ sung.`, alias: 'Hộp việc, Cần bổ sung, Công việc của tôi' },
  hangCho: { title: 'Gọi số', desc: `Gọi người tiếp theo trong hàng chờ đến ${t('quay')} của bạn.` },
  docs: { title: `${T('vanBan')} đã cấp`, desc: 'Tải bản PDF, thu hồi khi cần.' },
  operations: { title: 'Theo dõi tiến độ', desc: `${T('hoSo')} đang ở bước nào, ${t('hoSo')} nào chờ quá lâu.`, alias: `Vận hành, ${T('hoSo')} đang chạy` },
  lienThong: { title: 'Dữ liệu của phòng', desc: `Tệp và số liệu ${t('phongBan')} đưa vào, và những chỗ cần sửa cho khớp.`, alias: 'Liên thông dữ liệu' },
  napTep: { title: 'Tải tệp lên', desc: '' },
  xemDuLieu: { title: 'Dữ liệu của phòng', desc: '' },
  cauHinhDuLieu: { title: 'Cấu hình dữ liệu', desc: 'Nối nguồn dữ liệu, và xem các nguồn khớp nhau đến đâu.', alias: 'Cấu hình nguồn, Đăng ký nguồn, Bản đồ liên thông, Từ điển dữ liệu' },
  hoiDap: { title: 'Hỏi đáp', desc: `Hỏi bằng lời thường về chi tiêu, ngân sách và các ${t('deNghi')}; câu trả lời dẫn về dữ liệu gốc.` },
  baiHoc: { title: 'Bài học', desc: `Lý do ${t('hoSo')} bị trả về lặp lại nhiều lần, và cách sửa để không lặp lại.` },
  hopDen: { title: 'Nhật ký quyết định', desc: 'Ai đã quyết định gì, lúc nào, và đã thấy gì lúc đó. Bản ghi không ai sửa được.', alias: 'Hộp đen quyết định' },
  theoNgay: { title: 'Tổ chức theo ngày', desc: `Xem ${t('donVi')}, vai trò duyệt, hạn mức và số liệu chi tiêu như tại một ngày trong quá khứ.` },
  banSao: { title: 'Dữ liệu tổ chức', desc: `Tìm ${t('donVi')}, người, nhà cung cấp hoặc ngân sách và xem mọi thứ liên quan.`, alias: 'Tra cứu tổ chức, Đồ thị tổ chức, Toàn cảnh, Bản sao số, EKG', words: 'Nhà cung cấp, danh sách nhà cung cấp, công ty bán hàng' },
  thietBi: { title: 'Thiết bị', desc: `Số đo trực tiếp của từng thiết bị và ${t('deNghi')} được mở khi vượt mức cho phép.`, alias: 'Bản sao số của thiết bị' },
  xemTep: { title: 'Xem tệp đã xuất', desc: 'Dành cho kỹ thuật: mở tệp JSON-LD hoặc NGSI-LD ngay trong trình duyệt, kiểm tra và xem từng mục.' },
  quyChe: { title: 'Quy chế', desc: `Quy chế nội bộ tách thành các Điều, điều nào đã có quy tắc trong ${t('quyTrinh')}, và bản mới ảnh hưởng ${t('quyTrinh')} nào.` },
  thayDoi: { title: 'Tác động thay đổi', desc: `Một thay đổi của ${t('quyTrinh')} ảnh hưởng bước, quy tắc, quy chế và ${t('hoSo')} đang xử lý nào; đường đi thực tế so với thiết kế.` },
  insights: { title: 'Lý do hay bị trả lại', desc: `${T('hoSo')} hay bị trả về hoặc từ chối vì sao, và quy tắc có thể rút ra từ đó.`, alias: 'Vướng mắc, Bài học' },
  xacNhan: { title: 'Xem lại trước khi thay đổi', desc: '' },
  ketNoiAI: { title: 'Kết nối trợ lý AI', desc: 'Hỏi và xử lý việc trong PlacetFlow ngay từ Claude hoặc ChatGPT, bằng tài khoản của bạn.' },
  settings: { title: 'Tên tổ chức', desc: 'Tên, số điện thoại và cách gọi dùng trên mọi trang và giấy tờ.', alias: 'Tổ chức, Cài đặt, Từ ngữ', words: 'Tên công ty, tên trường, đổi tên, quốc hiệu' },
  setup: { title: 'Thiết lập từ tệp', desc: `Tạo ${t('donVi')}, tài khoản nhân viên và ngân sách cùng lúc từ bảng Excel.`, alias: 'Cài gói ngành' },
  admin: { title: `Quản lý ${t('quyTrinh')}`, desc: `Tạo, sửa và theo dõi tình trạng các ${t('quyTrinh')}.` },
  users: { title: `Người và ${t('donVi')}`, desc: `Ai làm ở ${t('donVi')} nào, giữ vai trò gì, và ai duyệt cho ${t('donVi')} đó.`, alias: `Người dùng, ${T('donVi')}`, words: `Tài khoản, nhân viên, mật khẩu, ${t('phongBan')}` },
  account: { title: 'Tài khoản và mật khẩu', desc: '', alias: 'Xác nhận bằng vân tay hoặc khuôn mặt, Passkey' },
  plugins: { title: 'Tiện ích mở rộng', desc: `Dịch vụ làm thêm một bước trong ${t('quyTrinh')}, như kiểm tra mã số thuế.`, alias: 'Plugin' },
  roles: { title: 'Vai trò', desc: `Vai trò quyết định một người thấy trang nào và duyệt ${t('hoSo')} nào.` },
  system: { title: 'Trạng thái hệ thống', desc: '' },
  canvas: { title: `Soạn ${t('quyTrinh')}`, desc: '' },
  app: { title: 'Ứng dụng', desc: '' },
  home: { title: 'Trang chính', desc: '', alias: 'Cổng ứng dụng' },
})

export type PageKey =
  | 'overview' | 'catalog' | 'new' | 'mine' | 'track' | 'tasks' | 'workbench' | 'hangCho' | 'docs'
  | 'operations' | 'lienThong' | 'napTep' | 'xemDuLieu' | 'cauHinhDuLieu' | 'hoiDap' | 'baiHoc' | 'hopDen' | 'theoNgay'
  | 'banSao' | 'thietBi' | 'xemTep' | 'quyChe' | 'thayDoi' | 'insights' | 'xacNhan'
  | 'ketNoiAI' | 'settings' | 'setup' | 'admin' | 'users' | 'account'
  | 'registers' | 'plugins' | 'roles' | 'system' | 'canvas' | 'home' | 'app'

export type HubId = 'admin' | 'operations' | 'banSao'
export type HubConfig = { title: string; tabs: [PageKey, string][] }
export type TabItem = { id: PageKey; title: string }
export type HubTabs = { hub: HubId; title: string; tabs: TabItem[] }

// Sidebar groups: daily work (its label is only read aloud), applications, managing, system administration.
export const WORK = 'Công việc hằng ngày'
export const MANAGE = 'Quản lý'
export const SYSTEM = 'Hệ thống'
export const APPS = 'Ứng dụng'
const START = 'start:'
const APP = 'app:'
const inApp = (name: string): boolean => name === 'app' || name === 'appPage' || name === 'appCase'
// The title of a process ({ key, name }): a BPMN without a name is shown by its key, never as a blank title.
export const processTitle = (p: NavProcess | null | undefined): string => p?.name || p?.key || ''

// Whether the user reviews anything: a role with a department (api.vai_tro.phong_ban, as /api/roles lists them) is a
// reviewing group, the rule the chat channels follow, so an organization's own roles need no list in the code. Someone
// with none only gets their own supplement steps.
export function canReview(roles: string[], catalog: RoleCatalogItem[] | null | undefined): boolean {
  if (!catalog?.length) return true
  const reviewing = new Set(catalog.filter((r) => r.phong_ban).map((r) => r.ma))
  return roles.some((r) => reviewing.has(r))
}
// Lucide icon name of each sidebar item (drawn by UiIcon.vue).
const ICON: Partial<Record<PageKey, string>> = { home: 'house', account: 'key-round', ketNoiAI: 'plug', registers: 'table', overview: 'layout-dashboard', tasks: 'inbox', hangCho: 'megaphone', catalog: 'library-big', mine: 'file-text', docs: 'file-check-2', admin: 'workflow', operations: 'activity', insights: 'chart-column', settings: 'building-2', users: 'user-cog', setup: 'upload', roles: 'key-round', system: 'heart-pulse', plugins: 'puzzle', lienThong: 'network', hopDen: 'shield-check', theoNgay: 'history', banSao: 'waypoints', quyChe: 'scroll-text', hoiDap: 'message-circle-question', baiHoc: 'lightbulb', thayDoi: 'git-compare' }
const item = (id: PageKey, extra: Partial<NavItem> = {}): NavItem => ({ id, title: pages()[id].title, icon: ICON[id]!, href: routeOf(id), ...extra })
const withCount = (id: PageKey, n: number | undefined): NavItem => item(id, (n as number) > 0 ? { count: n } : {})

// Hubs: one sidebar item that groups several pages as tabs (PageTabs.vue). It opens the tab with its own id, or the first one the viewer has.
// A function, like pages(): the dictionary words are known only after main.ts has read /api/config.
export const hubs = (): Record<HubId, HubConfig> => ({
  admin: { title: pages().admin.title, tabs: [['admin', T('quyTrinh')], ['quyChe', 'Quy chế']] },
  operations: { title: pages().operations.title, tabs: [['operations', 'Tiến độ'], ['insights', pages().insights.title]] },
  banSao: { title: pages().banSao.title, tabs: [['lienThong', pages().lienThong.title], ['banSao', 'Tra cứu tổ chức'], ['thietBi', pages().thietBi.title], ['cauHinhDuLieu', pages().cauHinhDuLieu.title]] },
})
const hubOfRoute = (name: string): HubId | undefined => Object.entries(hubs()).find(([, h]) => h.tabs.some(([id]) => id === name))?.[0] as HubId | undefined

// Whether the sidebar (and a tab strip) offers a page to this user: each page answers one role's question (App.vue's
// route guard asks the same). The overview is for whoever needs the whole picture; a requester's own requests are
// "Đề nghị của tôi". The documents page is for the groups that issue papers (capPhat, GET /api/documents/quyen):
// a holder takes a paper from its tracking page. reviewer is unknown (undefined) until the role list loads.
export function shown(id: string, { roles, reviewer, hasInsights, lienThong = false, capPhat = false, thietBi = false }: NavContext): boolean {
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
    // The decision log answers leaders and process admins only (hop-den-routes.ts).
    case 'hopDen': return leaders
    case 'banSao': case 'quyChe': return leaders
    case 'thietBi': return leaders && thietBi
    case 'lienThong': return !!lienThong
    case 'settings': return board || roles.includes('quan-tri-he-thong')
    // It writes what each of the three guards; the BFF checks again.
    case 'setup': return board && admin && roles.includes('quan-tri-he-thong')
    case 'users': case 'roles': case 'system': case 'plugins': case 'cauHinhDuLieu': return roles.includes('quan-tri-he-thong')
    default: return false
  }
}

const firstOf = (hub: HubId, tabs: TabItem[]): PageKey | undefined => (tabs.find((x) => x.id === hub) ?? tabs[0])?.id
const shownTabs = (hub: HubId, ctx: NavContext): TabItem[] => hubs()[hub].tabs.filter(([id]) => shown(id, ctx)).map(([id, title]) => ({ id, title }))

// A hub of which the viewer sees one page only is that page, by its name and icon: somebody who may only read the regulations is
// not sent to an empty "Quản lý quy trình".
function faceOf(hub: HubId, tabs: TabItem[]): { title: string; icon: string } {
  const only = tabs.length === 1 ? tabs[0]!.id : undefined
  return only ? { title: pages()[only].title, icon: ICON[only] ?? ICON[hub]! } : { title: hubs()[hub].title, icon: ICON[hub]! }
}

// What somebody who holds this one role finds in the menu beyond what everybody has: said beside the role, so it cannot fall behind.
// head: the role of a unit, whose holders see its data.
export function pagesOfRole(role: string, { reviewer = false, head = false }: { reviewer?: boolean; head?: boolean } = {}): string[] {
  const ids = (ctx: NavContext) => navGroups(ctx).flatMap((g) => g.items)
  const common = new Set(ids({ roles: [], reviewer: false }).map((i) => i.id))
  return ids({ roles: [role], reviewer, lienThong: head, registers: role === 'quan-tri-quy-trinh' }).filter((i) => !common.has(i.id)).map((i) => i.title)
}

// The tab strip of a route: { hub, title, tabs } for a hub member, else null.
export function tabsOf(routeName: string, ctx: NavContext): HubTabs | null {
  const hub = hubOfRoute(routeName)
  if (!hub) return null
  const tabs = shownTabs(hub, ctx)
  return { hub, title: faceOf(hub, tabs).title, tabs }
}

// Whether there is anything to start; a list that did not load keeps the way in, and the page says so itself.
export const canCreate = ({ processes = [], studioCount = 0, processesFailed }: Pick<NavContext, 'processes' | 'studioCount' | 'processesFailed'>): boolean => processes.length + studioCount > 0 || !!processesFailed

// Creating is a button above the list (canCreate), not an item. A group with no item the user may open is left out.
// The integration map shows for whoever the BFF lets see it (a unit head too), so App.vue passes its answer as lienThong.
export function navGroups(ctx: NavContext): NavGroup[] {
  const { taskCount, hangCho } = ctx
  const hubItem = (hub: HubId): NavItem | false => {
    const tabs = shownTabs(hub, ctx)
    return tabs.length > 0 && { id: hub, ...faceOf(hub, tabs), href: routeOf(firstOf(hub, tabs)!) }
  }
  const work = [item('home'), withCount('tasks', taskCount), item('mine'), shown('docs', ctx) && item('docs'), hangCho !== undefined && withCount('hangCho', hangCho)]
  // Told apart by their letters: one drawing for all of them would say nothing.
  const apps = (ctx.apps ?? []).map((a): NavItem => ({ id: APP + a.key, title: a.name, icon: 'app-window', href: routeOf('app', { key: a.key }), letters: initials(a.name), ...(a.waiting > 0 && { count: a.waiting }) }))
  const manage = [shown('overview', ctx) && item('overview'), hubItem('operations'), hubItem('admin'), !!ctx.registers && item('registers'), hubItem('banSao'), shown('hopDen', ctx) && item('hopDen')]
  const system = [...(['users', 'plugins', 'system', 'settings'] as PageKey[]).filter((id) => shown(id, ctx)).map((id) => item(id))]
  return ([['work', WORK, work], ['apps', APPS, apps], ['manage', MANAGE, manage], ['system', SYSTEM, system]] as [NavGroup['id'], string, (NavItem | false)[]][])
    .map(([id, label, items]) => ({ id, label, items: items.filter(Boolean) as NavItem[] }))
    .filter((g) => g.items.length)
}

// The bar at the bottom of a phone: the daily places, with creating in the middle.
export function dailyBar(ctx: NavContext): NavItem[] {
  const work = navGroups(ctx)[0]!.items
  const [home, tasks, mine] = ['home', 'tasks', 'mine'].map((id) => work.find((i) => i.id === id)!) as [NavItem, NavItem, NavItem]
  return [home, tasks, ...canCreate(ctx) ? [item('catalog', { title: 'Tạo', icon: 'plus' })] : [], { ...mine, title: 'Của tôi' }]
}

// The account menu: the person's account, the outside assistant, then whatever else apps.json lists (Chat).
export function accountLinks(listed: Pick<PortalApp, 'id' | 'name' | 'url' | 'external'>[]): AccountLink[] {
  const known = (id: string): AccountLink[] => listed.filter((a) => a.id === id).map((a) => ({ id, label: a.name, href: a.url, external: a.external }))
  return [{ id: 'account', label: pages().account.title, href: routeOf('account') }, ...known('mcp'),
    ...listed.filter((a) => !['tai-khoan', 'mcp'].includes(a.id)).flatMap((a) => known(a.id))]
}

// A long group shows its first items and the open one; `more` is how many it leaves out.
const FOLD = 6
export function foldItems(items: NavItem[], current: string | undefined, open: boolean): { shown: NavItem[]; more: number } {
  if (open || items.length <= FOLD + 1) return { shown: items, more: 0 }
  const shown = items.filter((i, at) => at < FOLD || i.id === current)
  return { shown, more: items.length - shown.length }
}

// What the quick search finds by name: every item of the sidebar (a hub by its pages, so it never opens one the user lacks), creating,
// and the pages of the account menu, each with what it is for.
export function searchItems(ctx: NavContext): NavItem[] {
  const map = pages()
  const found = navGroups(ctx).flatMap((g) => g.items).flatMap((i) => ((hubs() as Partial<Record<string, HubConfig>>)[i.id] ? shownTabs(i.id as HubId, ctx).map((x) => item(x.id, { icon: ICON[x.id] ?? i.icon })) : [i]))
  // Pages that stand below another in the sidebar.
  const below = (['roles', 'setup'] as PageKey[]).filter((id) => shown(id, ctx)).map((id) => item(id))
  return [...canCreate(ctx) ? [item('catalog')] : [], ...found, ...below, item('account'), ...ctx.mcp ? [item('ketNoiAI')] : []]
    .map(({ count: _, ...i }) => { const { alias, words, desc } = map[i.id as PageKey] ?? {}; const by = [words, alias].filter(Boolean).join(', '); return { ...i, ...desc && { sub: desc }, ...by && { words: by } } })
}

const REGISTERS = { registerNew: 'registers', register: 'registers', registerImport: 'registers', registerRow: 'registers' }
// The page (key of pages()) a route shows: a task is a page of the inbox, a started process a new request.
export const pageOf = (route: { name: string }): PageKey => (({ appPage: 'app', appCase: 'app', task: 'tasks', start: 'new', canvasOpen: 'canvas', hopDenChiTiet: 'hopDen', trinhDien: 'banSao', mucToChuc: 'banSao', laySo: 'catalog', units: 'users', ...REGISTERS }) as Record<string, PageKey>)[route.name] ?? route.name as PageKey

// The sidebar item a route lights up; creating lights its button.
export function itemOf(route: { name: string; params?: Record<string, string>; query?: Record<string, string> }): string {
  // A case opened from another page (?ve=) keeps that place lit, as its way back names it.
  if (route.name === 'appCase' && ['home', 'tasks', 'mine', 'operations'].includes(route.query?.ve ?? '')) return route.query!.ve!
  if (inApp(route.name)) return APP + route.params?.key
  return (({ workbench: 'tasks', start: 'catalog', new: 'catalog', task: 'tasks', track: 'mine', canvas: 'admin', canvasOpen: 'admin', hopDenChiTiet: 'hopDen', trinhDien: 'banSao', mucToChuc: 'banSao', xemTep: 'banSao', napTep: 'banSao', xemDuLieu: 'banSao', baiHoc: 'operations', theoNgay: 'banSao', hoiDap: 'overview', thayDoi: 'admin', laySo: 'catalog', units: 'users', roles: 'users', setup: 'settings', ...REGISTERS }) as Record<string, string>)[route.name] ?? hubOfRoute(route.name) ?? route.name
}

// The route a sidebar item opens: { name, params } for routeOf.
// ctx as navGroups takes it.
export function routeOfItem(id: string, ctx?: NavContext): { name: string; params: Record<string, string> } {
  if ((hubs() as Partial<Record<string, HubConfig>>)[id] && ctx) return { name: firstOf(id as HubId, shownTabs(id as HubId, ctx)) ?? id, params: {} }
  if (id.startsWith(APP)) return { name: 'app', params: { key: id.slice(APP.length) } }
  if (id.startsWith(START)) return { name: 'start', params: { key: id.slice(START.length) } }
  return { name: id, params: {} }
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

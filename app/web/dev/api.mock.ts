// SPDX-License-Identifier: Apache-2.0
// Stand-in for web/src/core/api.ts under `vite --mode mock`: no Keycloak, no BFF. ?as=sv|ctsv|admin|qtdt|lead|tp|nv|ql picks the user,
// ?empty=1 empties every list, ?many=1 gives 400 tasks, ?long=1 gives the longest name and words, ?fail=<path> makes that path fail,
// ?slow=1 answers in 1 s, ?stale=1 makes a deploy on the current version answer 409, ?stripped=1 makes an upload lose its spec,
// ?limited=1 makes the change-impact answers say they were cut short, ?slowPreview=1 answers an upload preview after 1.5 s, ?llmDown=1 makes the assistant answer 503,
// ?bao=<n> tells an account with no part in the applications of n results, ?tiep=1 lets a request that was just sent reach its first reviewer, ?khongAI=1 is a server without a model, ?troLyLoi=1 fails the first question to the assistant, ?tacDongCham=<ms> makes the impact of a task take that long. The canvas routes run the
// server's own codec and checks on the designer's sample processes.
import './node-shim.ts'
import * as F from './fixtures.ts'
import { requestGuidance } from '../../server/requests/assistance.ts'
import * as B from './builder-fixtures.ts'
import { defaultPage } from '../../server/studio/enrollment/manifest.ts'
import { isDestination } from '../../server/studio/presentation.ts'
import { studioKey } from '../../server/studio/workspace.ts'
import { inUse, studioMock, receptionMock } from './studio.mock.ts'
import { registerMock, unitRegistersMock } from './registers.mock.ts'
import { ACCOUNTS, GROUPS, needReason, withdrawnTooLate, workspacesMock } from './workspaces.mock.ts'
import { figuresMock } from './figures.mock.ts'
import { purchaseMock, SUPPLIER } from './purchase.mock.ts'
import { noteAction } from '../src/core/account-action.ts'
import type { HandledRequestItem } from '../../server/requests/types.ts'
import { apiError, noAnswer } from '../src/core/api-error.ts'
import type { ApiOptions } from '../src/core/api.ts'
import { validateConfig, configFrom } from '../../server/org/terms.ts'
import { WITHDRAWN } from '../../server/workflow/progress.ts'
import { DAYS } from '../../server/insights/overview.ts'
import type { Notice } from '../../server/registers/automation.ts'
import { build, packageFiles } from '../../server/builder/build.ts'
import { graphToPackage, packageToGraph, specToGraph } from '../../server/canvas/codec.ts'
import { changedSentences } from '../../server/canvas/sentences.ts'
import { orgFindings } from '../../server/canvas/org.ts'
import { perStep } from '../../server/canvas/per-step.ts'
import { labelCtx } from '../../server/canvas/structure.ts'
import { simulate } from './simulation.mock.ts'
import { checkGraph, checkGraphShape } from '../../server/canvas/check.ts'
import { checkManifest, majorOf } from '../../server/plugins/manifest.ts'
import { runSnippet } from '../../server/plugins/run-snippet.ts'
import { prepareGraph } from '../../server/canvas/model.ts'
import { remapGraph } from '../../server/canvas/import.ts'
import { normalizeSpec } from '../../server/builder/spec-normalize.ts'
import { stepSamples } from './steps.mock.ts'
import { dataRoute, finish, isOver, MINE } from './data.mock.ts'
import { availableTemplates } from '../../server/workflow/templates.ts'
import type { DangGoi } from '../../server/dich-vu/types.ts'
import { SOURCES } from '../../test/support/test-sources.ts'
import type { CanvasGraph, CanvasNode } from '../../server/canvas/types.ts'
import { plain } from '../../server/org/model.ts'
import { ADMIN_ROLES } from '../../server/org/users.ts'
import type { PluginManifest } from '../../server/plugins/types.ts'
import type { UnitApprover, UnitSummary } from '../../server/org/types.ts'
import type { ProcessSpec } from '../../server/builder/types.ts'
import { createChuanBi } from '../../server/tro-ly/chuan-bi.ts'
import { nhanViec } from '../../server/tro-ly/dan-duong.ts'
import { nhanKhaNang, traLoiKhaNang } from '../../server/tro-ly/kha-nang.ts'
import { hoiNhaCungCap, huongDan, laCauHoi, tachCau } from '../../server/ekg/duong-tat.ts'
import { trangOf } from '../../server/tro-ly/ngu-canh.ts'

const params = new URLSearchParams(location.search)
Object.assign(F.USERS, ACCOUNTS)
const who: string = F.USERS[params.get('as')!] ? params.get('as')! : 'ctsv'
const empty = params.has('empty')
F.model.on = !params.has('khongAI')
const user = F.USERS[who]
// ?dv=cho | ?dv=goi: the public service and the counter's line (fixtures.ts hangCho). Without it they do not exist.
let dv = params.get('dv')
let dangGoi: Partial<DangGoi> = {}
let daGoi = 0
const workspaces = workspacesMock(params, user)
const figures = figuresMock(workspaces)
const purchases = purchaseMock(params, user)
const list = <T>(rows: T[]): T[] => (empty ? [] : rows)

export const mockApi = true

export const kc = {
  authServerUrl: import.meta.env.VITE_KEYCLOAK_URL ?? `${location.origin}/auth`,
  realm: 'placetflow',
  tokenParsed: user,
  token: 'mock',
  init: async () => !new URLSearchParams(location.search).has('khach'), // ?khach opens the public landing page
  updateToken: async () => true,
  logout: () => { location.href = location.pathname + '?khach' }, // the front door
  // Keycloak's page answers at once: the app starts again and is told how it ended (?dung = stopped half way).
  login: async ({ action }: { action?: string } = {}) => { sessionStorage.setItem('mock-kc-action', action ?? ''); location.reload() },
}

const kcAction = sessionStorage.getItem('mock-kc-action')
if (kcAction) { sessionStorage.removeItem('mock-kc-action'); noteAction(params.has('dung') ? 'cancelled' : 'success', kcAction) }

type BaiHocOverride = { hidden?: boolean; rule?: F.MockBaiHocRule }
const state = {
  config: F.config(params.has('long')),
  tasks: list(F.tasks(params.has('staff') ? 'staff' : who)),
  documents: list(F.documents(user.preferred_username)),
  reminded: new Set<string>(),
  given: {} as Record<string, { ten: string; luc: string | null }>,
  checked: new Map<string, F.MockChecked>(),
  staleForm: false,
  versions: {} as Record<string, number>,
  baiHoc: {} as Record<string, Record<string, BaiHocOverride>>,
  users: list(F.managedUsers()),
  units: list(F.units()),
  roleAdmin: F.roleAdmin(),
  quyChe: F.quyCheSeed(),
  plugins: params.has('khongPlugin') ? [] as F.MockPluginItem[] : [F.pluginMstCheck()],
  requests: list(who === 'sv' ? F.requests() : F.requests().slice(0, 3)),
}

const samples = params.has('mau') ? stepSamples() : []
const finished = new Set<string>() // tasks done in this session
const decidedNow: HandledRequestItem[] = [] // and what was decided there, the latest first
let reads = 0
// Keep the mock list and tracking detail consistent with writes made in this session.
const receiptEvents = new Map<string, { at: string; text: string }>()
const sentNow = new Map<string, { sent: ReturnType<typeof F.details>; resend: ReturnType<typeof F.resendOf> }>()
const looked = new Set<string>()
// The steps of a request once its sender answered: whoever asked reads it again, or has it already.
const answered = (steps: NonNullable<ReturnType<typeof F.timeline>>['steps'], at: string, state: 'next' | 'current') =>
  steps.map((s, i, all) => (s.supplement && s.state === 'current' ? F.answerAt({ at }) : all[i - 1]?.supplement && s.state === 'next' ? { ...s, state } : s))
const pause = () => new Promise((r) => setTimeout(r, params.has('slow') ? 1000 : params.has('instant') ? 0 : 150))
const pdf = () => new Blob(['%PDF-1.7 mock'], { type: 'application/pdf' })

// Spec 4: the regulation pages, in the shapes of the BFF (spec C3); one regulation held in `state.quyChe`.
function quyCheRoute(route: string, method: string, body: Record<string, unknown>, query: string): unknown {
  const q = new URLSearchParams(query)
  const s = state.quyChe
  if (route === '/quy-che') return method === 'GET' ? F.quyCheList(who, s) : F.quyCheRegister(who, s, body)
  if (route === '/quy-che/xem-truoc') return F.quyChePreview(who, s, body)
  if (route === '/quy-che/ung-vien') return F.quyCheUngVien(who, q.get('quyTrinh'))
  const [, , ma, tail] = route.split('/')
  if (method === 'GET' && !tail) return F.quyCheDetail(who, s, decodeURIComponent(ma), q.get('phienBan'))
  if (method === 'GET' && tail === 'so-sanh') return F.quyCheCompare(who, s, decodeURIComponent(ma), q.get('tu'))
  if (method === 'POST' && tail === 'de-xuat') return F.quyCheDeXuat(who, s, decodeURIComponent(ma), body)
  if (method === 'POST' && tail === 'lien-ket') return F.quyCheLink(who, s, decodeURIComponent(ma), body)
  if (method === 'GET' && tail === 'mo-phong') return F.quyCheMoPhongForm(who, s, decodeURIComponent(ma), q.get('ref'))
  if (method === 'POST' && tail === 'mo-phong') return F.quyCheMoPhong(who, s, decodeURIComponent(ma), body)
  throw new Error(`Chưa có dữ liệu giả cho ${method} ${route}`)
}

const D = 86_400_000
const now = (ms = 0): string => new Date(Date.now() + ms).toISOString()
// The plugin admin routes as server/plugins/routes.ts answers them (400 problems, 409 usedBy); ?secretNull makes a new install come without a
// secret, ?khongKho is a server with no catalog, ?khongGoiVe is a service that never calls back. A new service calls back after 8 s.
const CATALOG = { url: 'https://kho.example/catalog/index.json', name: 'PlacetFlow', keyId: '338724b62ee33b61' }
const offered = (): PluginManifest[] => {
  const base = F.pluginMstCheck().manifest
  const like = (id: string, version: string, title: string, description: string, egress: string[] = []): PluginManifest => ({ ...base, id, version, title, description, egress } as PluginManifest)
  return [{ ...base, version: '1.1.0' } as PluginManifest, like('sdt-chuan-hoa', '1.0.0', 'Chuẩn hóa số điện thoại', 'Đưa số điện thoại về một cách viết và cho biết nhà mạng'), like('ty-gia', '1.2.0', 'Lấy tỷ giá ngoại tệ', 'Quy đổi số tiền theo tỷ giá bán trong ngày của ngân hàng', ['portal.vietcombank.com.vn']),
    ...(params.has('long') ? [like('doi-chieu-hoa-don', '1.0.0', 'Đối chiếu hóa đơn điện tử với cơ sở dữ liệu của cơ quan thuế và danh sách nhà cung cấp', 'Kiểm số hóa đơn, mã số thuế người bán, ngày lập, tổng tiền và trạng thái hủy, thay thế hay điều chỉnh của từng hóa đơn trong bảng kê', ['hoadondientu.gdt.gov.vn', 'tracuuhoadon.example.com.vn'])] : [])]
}
function pluginRoute(route: string, method: string, body: Record<string, unknown>): unknown {
  if (!F.USERS[who].realm_access.roles.includes('quan-tri-he-thong')) throw apiError(403, { message: F.NOT_SYSTEM_ADMIN })
  const find = (id: string) => state.plugins.find((p) => p.id === id)
  const run = (manifest: PluginManifest) => runSnippet({ manifest: { runtime: { image: `ghcr.io/placetflow/${manifest.id}:${manifest.version}` } }, clientId: `plugin-${manifest.id}`, gatewayUrl: 'http://localhost:9080', tokenUrl: 'http://localhost:9080/auth/realms/placetflow/protocol/openid-connect/token' })
  if (method === 'GET' && route === '/admin/plugins') return state.plugins.map((p) => ({ ...p, revokedRuns: null, connected: p.enabled && !params.has('khongGoiVe') && Date.now() - Date.parse(p.updated_at) > 8000 }))
  const kho = () => (params.has('khongKho') ? { catalogs: [], entries: [] } : { catalogs: [{ ...CATALOG, generatedAt: now(-2 * D), fetchedAt: now(-D / 8), error: null }],
    entries: offered().map((manifest) => { const has = find(manifest.id); return { id: manifest.id, version: manifest.version, title: manifest.title, description: manifest.description, license: manifest.license, author: { name: 'PlacetFlow' }, trust: 'chinh-thuc', catalog: CATALOG, reason: null,
      state: !has ? 'chua-cai' : has.version === manifest.version ? 'da-cai' : 'co-ban-moi', installedVersion: has?.version ?? null, installedSource: null } }) })
  if (route === '/admin/plugins/catalog') return kho()
  if (route === '/admin/plugins/catalog/refresh') return { results: [{ url: CATALOG.url, ok: true }], ...kho() }
  if (route === '/admin/plugins/catalog/import') throw apiError(400, { message: 'Tệp không phải gói danh mục tiện ích' })
  if (/^\/admin\/plugins(\/(catalog|url))?(\/(preview|install))?$/.test(route)) {
    const { manifest, problems } = checkManifest(route.includes('/catalog/') ? offered().find((x) => x.id === body.id) : route.includes('/url/') ? offered()[2] : body.manifest)
    const old = manifest && find(manifest.id)
    if (route.endsWith('preview')) return { manifest, problems, warnings: route.includes('/url/') ? ['Tiện ích này không có chữ ký: chỉ thêm khi bạn tin người làm ra nó'] : [], upgrade: old ? { from: old.version, major: majorOf(manifest!.version) !== majorOf(old.version) } : null }
    if (problems.length) throw apiError(400, { message: problems[0], problems })
    if (old && majorOf(old.version) !== majorOf(manifest!.version) && old.usedBy.length) throw apiError(409, { message: 'Còn quy trình đang dùng phiên bản lớn cũ', usedBy: old.usedBy })
    const plugin = { ...F.pluginMstCheck(), id: manifest!.id, version: manifest!.version, manifest, enabled: old ? old.enabled : true, updated_at: now(0), usedBy: old?.usedBy ?? [], runs: old?.runs ?? [] } as F.MockPluginItem
    state.plugins = old ? state.plugins.map((p) => (p.id === plugin.id ? plugin : p)) : [...state.plugins, plugin]
    const keepOld = old || params.has('secretNull')
    return { plugin, clientId: `plugin-${manifest!.id}`, secret: keepOld ? null : F.pluginSecret(), run: run(manifest!), ...(!old && params.has('secretNull') && { message: 'Tài khoản kết nối đã có sẵn nên chưa có khóa; hãy tạo khóa mới cho tiện ích.' }) }
  }
  const [, , , id, action] = route.split('/')
  const row = find(decodeURIComponent(id))
  if (!row) throw apiError(404, { message: 'Không tìm thấy tiện ích' })
  if (action === 'secret') return { clientId: `plugin-${row.id}`, secret: F.pluginSecret(), run: run(row.manifest) }
  if (method === 'DELETE') {
    if (row.enabled) throw apiError(409, { message: 'Hãy tắt tiện ích trước', usedBy: row.usedBy })
    if (row.usedBy.length) throw apiError(409, { message: 'Còn quy trình đang dùng tiện ích này', usedBy: row.usedBy })
    state.plugins = state.plugins.filter((p) => p !== row)
    return { id: row.id, removed: true }
  }
  row.enabled = action === 'enable'
  row.updated_at = now(0)
  return { plugin: row, usedBy: row.usedBy }
}

// Like a real response, every call returns a fresh copy, never the in-memory state itself.
export async function api<T = unknown>(path: string, options?: ApiOptions): Promise<T> {
  // A request is JSON on the wire: a body of reactive state must not reach the handlers (nor, through them, the clone below) as proxies.
  const result = await respond(path, options?.body === undefined ? options : { ...options, body: JSON.parse(JSON.stringify(options.body)) })
  return result instanceof Blob ? result as T : structuredClone(result) as T
}

// ?matMang=1: the first send of a form, a step or a withdrawal arrives and its answer is lost. ?matMang=truoc: it is lost on the way there.
let losing = params.get('matMang')
async function respond(path: string, options: ApiOptions = {}): Promise<unknown> {
  if (!losing || options.method !== 'POST' || !/^\/(requests(\/[^/]+\/withdraw)?|tasks\/[^/]+)$/.test(path)) return answer(path, options)
  const before = losing === 'truoc'
  losing = null
  if (!before) await answer(path, options)
  throw noAnswer(true)
}

async function answer(path: string, { method = 'GET', body, raw = false }: ApiOptions = {}): Promise<unknown> {
  await pause()
  console.info('[mock]', method, path)
  if (params.get('fail') === path.split('?')[0]) throw new Error('Lỗi thử nghiệm')
  const [route, query = ''] = path.split('?')
  const get = method === 'GET'
  const beside = /^\/tasks\/([^/]+)\/registers$/.exec(route)?.[1]
  if (beside) return unitRegistersMock((await answer('/tasks/' + beside) as { initiator?: string }).initiator, user.preferred_username, user.realm_access.roles)
  if (purchases.owns(route, body, query)) return purchases.respond(route, body, query)
  if (workspaces.owns(route, body)) return workspaces.respond(route, get, body, query)
  if (route === '/registers' || route.startsWith('/registers/')) return registerMock(route, get, body, user.preferred_username, user.realm_access.roles, query)
  const notices = () => registerMock('/registers/notices', true, undefined, user.preferred_username, user.realm_access.roles) as Notice[]
  if (route === '/studio' || route.startsWith('/studio/')) return receptionMock(route, get, body, user.realm_access.roles, params.has('intake'))
  if (route === '/admin/studio' || route.startsWith('/admin/studio/')) {
    const answer = studioMock(route, get, body, user.realm_access.roles, method === 'DELETE')
    const [, , , id, op] = route.split('/'), graph = ['publish', 'rollback', 'recover'].includes(op) && inUse(id)
    if (graph) workspaces.publish(studioKey(id), structuredClone(graph))
    return answer
  }
  // As the BFF: only the processes one of the user's roles may start (a process with no starter group is open to all).
  if (get && route === '/processes') {
    const rows = list([...F.startable(who).filter((p) => !B.stoppedKeys.has(p.key)), ...workspaces.processes(), ...purchases.processes(), ...(dv ? [F.dichVuRow] : [])])
    return state.staleForm ? rows.map((p) => ({ ...p, id: `${p.id}-moi`, fields: p.fields.slice(0, -1) })) : rows
  }
  if (get && route === '/roles') return [...state.roleAdmin.rows.map(({ ma, ten, phong_ban }) => ({ ma, ten, phong_ban })), ...(['nv', 'ql'].includes(who) ? GROUPS : []), ...(who === 'kt' ? [{ ma: 'ke-toan', ten: 'Kế toán', phong_ban: 'Phòng Kế toán' }] : [])]
  if (get && route === '/apps') return { apps: list(F.apps(who).apps) }
  if (get && route === '/config') return state.config
  if (method === 'PUT' && route === '/admin/config') {
    if (!F.canConfigure(who)) throw new Error('Bạn không có quyền đổi thông tin của tổ chức')
    const f = validateConfig(body, F.config().orgName)
    state.config = { ...configFrom(f, F.config().orgName), ai: F.model.on }
    return state.config
  }
  if (get && route === '/ban-tin') { const r = F.banTin(who, { checked: [...state.checked.values()] }); return empty ? { ...r, items: [], the: [], summary: null } : r }
  // The bulletin's buttons, as the BFF answers them (server/ekg/ban-tin-routes.ts); the mock keeps who was reminded and what was checked.
  if (route.startsWith('/ban-tin/')) return banTinRoute(route, method, query, body as Record<string, unknown> | undefined)
  // Liên thông with the data change tickets (luồng ghi); the owner's switch and the receive address answer as the BFF and keep nothing.
  if (get && route === '/lien-thong/quyen') return F.lienThongQuyen(who)
  if (get && route === '/lien-thong/ban-do') {
    if (!F.lienThongQuyen(who).banDo) throw apiError(403, { message: 'Bạn không có quyền xem cấu hình nguồn dữ liệu' })
    const r = F.lienThongBanDo(who)
    return { ...r, sources: empty ? [] : r.sources, open: empty ? [] : r.open.filter((o) => !isOver(o.viecId ?? '')) }
  }
  { const r = dataRoute(who, route, method, body as Record<string, unknown> | undefined, empty); if (r !== undefined) return r }
  if (route === `/tasks/${MINE}` && !get) { finish(MINE); return { ok: true } }
  if (get && route === '/admin/lien-thong/nguon') return F.lienThongNguon()
  if (get && route === '/lien-thong/phieu') {
    const r = await F.lienThongPhieu(who)
    return { nguon: r.nguon.map((s) => ({ ...s, phieu: empty ? [] : s.phieu.map((p) => (p.id === 44 && who === 'tp' ? { ...p, viecId: 'task-mau-phieu' } : p)) })) }
  }
  if (method === 'PUT' && /^\/lien-thong\/nguon\/\w+\/ap-ngay$/.test(route)) return { view: route.split('/')[3], apNgay: (body as Record<string, unknown> | undefined)?.apNgay === true }
  if (method === 'PUT' && /^\/admin\/lien-thong\/nguon\/\w+\/dich$/.test(route)) return { view: route.split('/')[4], coDiaChi: Boolean(String((body as Record<string, unknown> | undefined)?.diaChi ?? '').trim()) }
  if (get && route === '/overview') {
    // As the BFF: days defaults to 30; anything but 7, 30 or 90 is a 400 with this message.
    const days = DAYS.find((d) => String(d) === (new URLSearchParams(query).get('days') ?? '30'))
    if (!days) throw new Error(`Kỳ thống kê chỉ nhận ${DAYS.join(', ')} ngày`)
    const answer = F.overview(who, days, empty)
    answer.cards = answer.cards.map((c) => (c.id === 'waiting' ? { ...c, value: c.value + notices().length } : c))
    return answer.table ? { ...answer, table: [...answer.table, ...figures.table(days)] } : answer
  }
  if (get && route === '/overview/nguon-goc') {
    const q = new URLSearchParams(query)
    const days = DAYS.find((d) => String(d) === (q.get('days') ?? '30'))
    if (!days) throw apiError(400, { message: `Kỳ thống kê chỉ nhận ${DAYS.join(', ')} ngày` })
    const answer = figures.lineage(days, q.get('so'), q.get('quyTrinh')) ?? F.lineage(who, days, q.get('so'), { quyTrinh: q.get('quyTrinh'), donVi: q.get('donVi') }, empty)
    if (!answer) throw apiError(404, { message: 'Không có số liệu này trên trang tổng quan của bạn' })
    if (answer.metric === 'waiting') return { ...answer, value: answer.value! + notices().length, items: [...answer.items, ...notices().map((n) => ({ kind: 'dong' as const, id: n.item, title: [n.label, n.code].filter(Boolean).join(' · '), at: n.due, note: `Đến hạn trong sổ ${n.name}`, href: `#/so-du-lieu/${n.book}/dong/${n.item}` }))] }
    return answer
  }
  if (get && /^\/requests\/[\w-]+\/timeline$/.test(route)) {
    const id = route.split('/')[2]
    const receipt = receiptEvents.get(id)
    const current = state.requests.find(r => r.process_instance_id === id)
    const timeline = F.timeline(id)
    if (current?.guidance.label === 'Đã rút lại') {
      const { sent, resend } = sentNow.get(id)!
      return { processInstanceId: id, process: current.process, processKey: current.process_key, title: current.title, status: current.status, done: true, running: false, taskId: null, documentId: null, paper: null, waitingSince: null, overdue: false, progress: null,
        steps: [], events: [{ at: current.created_at, text: 'Gửi đề nghị' }, receipt], seals: [], sent, resend, guidance: current.guidance, passedOver: null, canWithdraw: false, asksMore: false }
    }
    if (current && receipt && current.owner === user.preferred_username) {
      // ?tiep=1: the system is done with it by the second look, and the first reviewer has it.
      if (params.has('tiep') && looked.has(id)) {
        const step = F.processes.find((p) => p.key === current.process_key)!.steps[0]!
        Object.assign(current, { status: step.name, running: false, waitingSince: receipt.at, guidance: requestGuidance({}, { initiator: current.owner }, { name: step.name }, undefined, { holder: { name: 'Phòng Công tác sinh viên' } }) })
        return { processInstanceId: id, process: current.process, processKey: current.process_key, title: current.title, status: step.name, done: false, running: false, taskId: null, documentId: null, waitingSince: receipt.at, overdue: false, progress: null,
          steps: timeline ? answered(timeline.steps, receipt.at, 'current') : F.processes.find((p) => p.key === current.process_key)!.steps.map((s, i) => i ? s : { ...s, state: 'current' as const }), events: [receipt], seals: [], sent: sentNow.get(id)?.sent ?? [], guidance: current.guidance, resend: null, passedOver: null, canWithdraw: !timeline, asksMore: true }
      }
      looked.add(id)
      return {
        processInstanceId: id, process: current.process, processKey: current.process_key, title: current.title, status: current.status, done: false,
        running: true, taskId: null, documentId: null, paper: null, waitingSince: null, overdue: false, progress: null,
        steps: timeline ? answered(timeline.steps, receipt.at, 'next') : F.processes.find((p) => p.key === current.process_key)?.steps ?? [],
        events: [...(timeline?.events ?? []), receipt], seals: timeline?.seals ?? [], sent: timeline?.sent ?? sentNow.get(id)?.sent ?? [], guidance: current.guidance, resend: null, passedOver: null, canWithdraw: !timeline, asksMore: false,
      }
    }
    // As the BFF: an unknown id is a 404, someone else's request a 403.
    if (!timeline) throw new Error(F.NO_REQUEST)
    if (who !== 'sv') throw new Error(F.NOT_OWNER)
    return timeline
  }
  if (get && route === '/me/passkey') return { registered: !params.has('khongPasskey') }
  // A card an outside assistant laid down (server/mcp/the-routes.ts): #/xac-nhan/the-1. ?theLoi=1: the person may not do it.
  if (route === '/the/the-1' && get) return F.webCard()
  if (route === '/the/the-1/xac-nhan') return { results: F.webCard().calls.map(({ method, path }) => ({ method, path, status: params.has('theLoi') ? 403 : 200, message: params.has('theLoi') ? 'Bạn không có quyền đổi đơn vị' : '' })) }
  if (route === '/the/the-1/bo') return null
  if (route.startsWith('/the/')) throw apiError(404, { message: 'Không tìm thấy thẻ này hoặc thẻ đã hết hạn.' })
  if (/^\/requests\/[\w-]+\/withdraw$/.test(route)) {
    const id = route.split('/')[2], request = state.requests.find((r) => r.process_instance_id === id)
    if (!request || request.owner !== user.preferred_username) throw apiError(403, { message: 'Chỉ người gửi được rút lại hồ sơ này' })
    const timeline = F.timeline(id)
    // ?tranh=1: somebody acts on the case first.
    if (params.has('tranh') || (timeline && !timeline.canWithdraw)) throw withdrawnTooLate()
    if (timeline) sentNow.set(id, { sent: timeline.sent, resend: F.resendOf(request.process_key, { title: request.title, note: String(timeline.sent.find((f) => f.id === 'note')!.value) }) })
    const at = new Date().toISOString()
    Object.assign(request, { status: 'Đã rút lại', done: true, running: false, taskId: null, waitingSince: null, overdue: false, guidance: requestGuidance({ endTime: at, deleteReason: WITHDRAWN }, { initiator: request.owner }, null) })
    receiptEvents.set(id, { at, text: 'Rút lại đề nghị' })
    return { ok: true }
  }
  if (get && route === '/hop-den') {
    const cursor = new URLSearchParams(query).get('cursor')
    if (cursor !== null && !/^\d+$/.test(cursor)) throw apiError(400, { message: F.NO_CURSOR })
    return empty ? { items: [], next: null } : F.hopDenList(who, cursor, Object.fromEntries(new URLSearchParams(query)))
  }
  if (get && route === '/hop-den/nguoi') return F.hopDenNguoi(who)
  if (get && route === '/hop-den/theo-goi-y') return F.hopDenTheoGoiY(who)
  if (get && /^\/hop-den\/\d+$/.test(route)) {
    const record = F.hopDenRecord(who, route.split('/')[2])
    if (!record) throw apiError(404, { message: F.NO_RECORD })
    return record
  }
  if (get && route === '/theo-ngay') {
    const ngay = new URLSearchParams(query).get('ngay') ?? ''
    if (!F.validNgay(ngay)) throw apiError(400, { message: F.NO_DATE })
    return F.theoNgay(who, ngay)
  }
  if (get && route === '/thiet-bi') return F.thietBi(empty)
  if (get && route.startsWith('/ban-sao/')) {
    const q = new URLSearchParams(query)
    const day = q.get('ngay') ?? undefined
    if (route === '/ban-sao/hom-nay') return F.banSaoHomNay(who, empty)
    if (route === '/ban-sao/tim') { const r = F.banSaoTim(who, q.get('q') ?? '', q.get('loai') ?? undefined); return empty ? { items: [] } : r }
    if (route === '/ban-sao/nut') {
      if (empty) throw apiError(404, { message: 'Không tìm thấy mục này trong dữ liệu tổ chức' })
      return F.banSaoNut(who, q.get('key') ?? '', day)
    }
    if (route === '/ban-sao/xuat') {
      const doc = F.banSaoXuat(who, q.get('dang'), day)
      return raw ? new Blob([`${JSON.stringify(doc, null, 2)}\n`], { type: 'application/ld+json' }) : doc
    }
  }
  if (route === '/thay-doi' || route.startsWith('/thay-doi/')) {
    const q = new URLSearchParams(query)
    const limited = params.has('limited')
    if (get && route === '/thay-doi') { const all = F.thayDoiList(who); return empty ? { processes: [] } : all }
    const [, , key, tail] = route.split('/')
    if (get && !tail && B.specAnswer(key)) return { ...F.thayDoiCompare('admin', 'mua-sam'), key, name: B.specAnswer(key)!.spec?.name ?? key }
    if (get && !tail) return F.thayDoiCompare(who, decodeURIComponent(key), { tu: q.get('tu'), den: q.get('den'), limited })
    if (method === 'POST' && tail === 'nhap' && B.specAnswer(key)) {
      // A process of the canvas mock: the sentences that really changed, without the tables.
      const draft = body as { baseVersion?: number; graph: CanvasGraph }, was = (canvasRoute(`/admin/canvas/process/${key}`, 'GET') as { graph: CanvasGraph }).graph
      return { ...F.thayDoiCompare('admin', 'mua-sam', { draft }), key, name: was.process.name, buoc: [], luat: [], cau: changedSentences(was, draft.graph, B.sentenceCtx()) }
    }
    if (method === 'POST' && tail === 'nhap') return F.thayDoiCompare(who, decodeURIComponent(key), { draft: body as { baseVersion?: number; graph?: CanvasGraph }, limited })
    if (get && tail === 'duong-di' && F.operations(who).some((p) => p.key === key)) return F.boardPaths(key!)
    if (get && tail === 'duong-di') return F.thayDoiPaths(who, decodeURIComponent(key), q.get('phienBan'), { limited })
    throw new Error(`Chưa có dữ liệu giả cho ${method} ${route}`)
  }
  if (route === '/quy-che' || route.startsWith('/quy-che/')) return quyCheRoute(route, method, body as Record<string, unknown>, query)
  if (get && route === '/requests') return [...purchases.requests(), ...list(workspaces.requests()), ...state.requests]
  if (get && route === '/hang-cho') return F.hangCho(dv, dangGoi, daGoi)
  if (dv && route === '/hang-cho/goi') { dv = 'goi'; dangGoi = {}; const { dangGoi: task } = F.hangCho(dv, {}, daGoi); if (!task) dv = 'cho'; return { task } }
  if (dv && route.startsWith('/hang-cho/')) {
    const viec = route.split('/')[3]
    if (viec === 'goi-lai') { dangGoi = { ...dangGoi, goiLai: (dangGoi.goiLai ?? 0) + 1 }; return { task: F.hangCho(dv, dangGoi, daGoi).dangGoi } }
    if (viec === 'uu-tien') { dangGoi = { ...dangGoi, uuTien: true }; return { ok: true } }
    if (viec === 'doi-chieu') {
      const khop = (body as { so?: string } | undefined)?.so === '079075001234'
      dangGoi = { ...dangGoi, doiChieu: khop ? 'khop' : 'khong-khop' }
      return { khop }
    }
    dv = 'cho' // vang, tra-ve, chuyen: the number leaves this counter
    if (viec !== 'tra-ve') daGoi++
    return { ok: true }
  }
  if (dv && route.startsWith('/tasks/t-goi')) {
    if (get) return F.viecGoi(route.split('/')[2])
    dv = 'cho'
    daGoi++
    return { ok: true }
  }
  if (dv && get && route === `/dich-vu/${F.DICH_VU_MA}`) return F.dichVuChiTiet()
  if (dv && method === 'POST' && route === `/dich-vu/${F.DICH_VU_MA}/phieu`) return F.phieuMoi()
  // ?viecMoi=1: every later read of the list holds one more task, as when somebody sends one meanwhile.
  if (get && route === '/tasks' && params.has('viecMoi') && reads++) state.tasks = [{ ...state.tasks[0]!, id: `task-moi-${reads}`, title: `Việc vừa đến số ${reads - 1}`, createTime: new Date().toISOString(), overdue: false }, ...state.tasks]
  if (get && route === '/tasks') return [...list(workspaces.tasks()), ...state.tasks]
  if (get && route === '/handled') {
    const q = new URLSearchParams(query), offset = Number(q.get('offset') ?? 0)
    // The system needs a moment to issue the paper of what was just approved.
    for (const h of decidedNow) if (h.paper === 'issuing' && Date.now() - Date.parse(h.decidedAt!) > 8000) Object.assign(h, { paper: 'issued', waitingFor: null, ending: 'Đã duyệt', endedAt: new Date().toISOString() })
    const all = list([...decidedNow, ...workspaces.handled(), ...(who === 'sv' ? [] : F.handled())]).sort((a, b) => String(b.decidedAt).localeCompare(String(a.decidedAt)))
    const end = offset + Number(q.get('limit') ?? 20)
    return { rows: all.slice(offset, end), total: all.length, next: end < all.length ? end : null }
  }
  if (get && route === '/insights/processes') return list(F.insightProcesses(who))
  if (get && route === '/operations') return list([...(params.has('ungdung') ? [] : F.operations(who)), ...figures.operations()])
  if (get && /^\/operations\/[\w-]+$/.test(route)) {
    const key = route.split('/')[2]
    const own = figures.board(key)
    if (own) return own
    if (!F.operations(who).some((p) => p.key === key)) throw apiError(403, { message: F.NOT_WATCHING })
    return F.operationsBoard(key, empty)
  }
  if (get && route === '/progress/thuong-cham') return empty ? [] : F.usuallySlow(who)
  if (get && route === '/progress') {
    const boards = [...(params.has('ungdung') ? [] : F.operations(who)), ...figures.operations()].map((p) => figures.board(p.key) ?? F.operationsBoard(p.key, empty))
    return F.progress(empty ? [] : boards, new URLSearchParams(query), { waiting: state.tasks, remindable: F.banTin(who).items.filter((i) => i.code === 'overdue').map((i) => i.key) })
  }
  if (get && route === '/documents') return state.documents
  if (get && route === '/documents/quyen') return { capPhat: state.documents.some((d) => user.realm_access.roles.includes(d.issuer_group)) }
  if (get && route === '/admin/processes') {
    if (!F.isAdmin(who)) throw new Error(F.NOT_ADMIN)
    return list([...B.adminRows(who), ...figures.processes()])
  }
  if (method === 'POST' && /^\/admin\/processes\/[\w-]+\/intake$/.test(route)) {
    const key = route.split('/')[3]!, { open } = body as { open: boolean }
    if (!workspaces.intake(key, open)) {
      const refusal = B.specRefusal(key, who)
      if (refusal) throw refusal
      B.stoppedKeys[open ? 'delete' : 'add'](key)
    }
    return { open }
  }
  if (get && /^\/admin\/processes\/[\w-]+\/file$/.test(route)) {
    const key = route.split('/')[3]!
    if (B.specRefusal(key, who)) throw apiError(404, { message: 'Không tìm thấy quy trình' })
    return new Blob([zipStore([{ name: `${key}.bpmn20.xml`, data: `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"><process id="${key}"/></definitions>` }]) as BlobPart], { type: 'application/octet-stream' })
  }
  if (get && /^\/admin\/processes\/[\w-]+\/deadletters$/.test(route)) {
    if (!F.isAdmin(who)) throw apiError(403, { message: F.NOT_ADMIN })
    const key = route.split('/')[3]
    const refusal = B.specRefusal(key, who)
    if (refusal) throw refusal
    const row = B.adminRows(who).find((r) => r.key === key)
    if (!row?.health?.deadLetters) return []
    return [
      { id: `dl-${key}-1`, processKey: key, processInstanceId: 'pi-mock-dl-1', title: 'Đề nghị đang chờ cấp phiếu', elementId: 'issue', elementName: 'Cấp phiếu phê duyệt', handlerType: 'external-worker-complete', createTime: new Date(Date.now() - 300_000).toISOString(), error: 'Lỗi kỹ thuật khi thực hiện bước tự động (HTTP 503)' },
      ...(row.health.deadLetters > 1 ? [{ id: `dl-${key}-2`, processKey: key, processInstanceId: 'pi-mock-dl-2', title: 'Đề nghị bổ sung thiết bị phòng họp', elementId: 'issue', elementName: 'Cấp phiếu phê duyệt', handlerType: 'external-worker-complete', createTime: new Date(Date.now() - 180_000).toISOString(), error: 'Lỗi kỹ thuật khi thực hiện bước tự động' }] : []),
    ]
  }
  if (method === 'POST' && /^\/admin\/deadletters\/[\w-]+\/retry$/.test(route)) {
    if (!F.isAdmin(who)) throw apiError(403, { message: F.NOT_ADMIN })
    const jobId = route.split('/')[3]
    const key = jobId.match(/^dl-([\w-]+)-\d+$/)?.[1]
    if (!key) throw apiError(403, { message: 'Không xác định được quy trình sở hữu việc tự động bị kẹt này' })
    const refusal = B.specRefusal(key, who)
    if (refusal) throw refusal
    return { ok: true, id: jobId, processInstanceId: 'pi-mock-dl-1', elementId: 'issue' }
  }
  if (get && /^\/tasks\/[\w-]+\/impact$/.test(route)) {
    if (params.has('tacDongCham')) await new Promise((r) => setTimeout(r, Number(params.get('tacDongCham')) || 5000))
    const found = F.impact(route.split('/')[2]), just = decidedNow.filter((h) => h.decision === 'duyet' && h.amount && h.process === F.processes.find((p) => p.key === 'duyet-to-trinh')!.name)
    return just.length && found.budget ? { ...found, budget: { ...found.budget, justApproved: { count: just.length, amount: just.reduce((sum, h) => sum + h.amount!, 0) } } } : found
  }
  if (get && /^\/tasks\/[\w-]+\/tuong-tu$/.test(route)) return F.similarRequests()
  if (get && route === '/hoi-dap/quyen') return F.hoiDapQuyen(who)
  if (route === '/tro-ly' && !get) return F.hoiDapAnswer()
  if (get && route.startsWith('/hoi-dap/nut/')) {
    const key = decodeURIComponent(route.slice('/hoi-dap/nut/'.length))
    return F.hoiNut(key) ? (await rules()).node({ username: user.preferred_username, token: '', roles: user.realm_access.roles }, key) : F.hoiDapNode(key)
  }
  if (route.startsWith('/bai-hoc')) return baiHocRoute(route, method, query, body as Record<string, unknown> | undefined)
  if (get && /^\/tasks\/[\w-]+\/lien-thong$/.test(route)) return samples.find((s) => s.row.id === route.split('/')[2])?.proposal
  if (get && /^\/tasks\/[\w-]+$/.test(route)) {
    const asked = route.split('/')[2]!, open = state.tasks.find((t) => t.id === asked)
    if (finished.has(asked)) throw apiError(404, { code: 'TASK_CLOSED', message: 'Việc này đã được xử lý hoặc không còn chờ duyệt' })
    const own = samples.find((s) => s.row.id === asked)
    if (own) return own.detail
    if (open && asked.startsWith('task-moi-')) return { ...F.taskDetail('task-hc1'), id: asked, details: [{ id: 'title', name: 'Nội dung', value: open.title }] }
    const found = F.taskDetail(route.split('/')[2]), detail = params.has('mua') && 'expense' in found && found.expense ? { ...found, details: [...found.details, SUPPLIER] } : found
    const afterSubmit = params.get('afterSubmit')
    if (route.includes('task-staff-') && isDestination(afterSubmit)) return { ...detail, page: { ...defaultPage(), afterSubmit } }
    return detail
  }
  if (get && (route.startsWith('/files/') || /^\/documents\/[\w-]+\/pdf$/.test(route))) return pdf()
  if (params.has('staleForm') && !state.staleForm && ['/agent/preflight', '/requests'].includes(route)) {
    state.staleForm = true
    throw apiError(409, { message: 'Quy trình vừa được cập nhật, hãy tải lại biểu mẫu' })
  }
  if (route === '/agent/preflight') return F.preflight((body as { processId: string; values: Record<string, unknown> }).processId, (body as { processId: string; values: Record<string, unknown> }).values, (body as { rulesOnly?: boolean }).rulesOnly)
  if (route === '/agent/draft') {
    if (typeof (body as { text?: unknown }).text !== 'string' || !(body as { text: string }).text.trim() || (body as { text: string }).text.length > 2000) throw new Error('Hãy mô tả yêu cầu (tối đa 2000 ký tự)')
    return F.draft((body as { processId: string }).processId)
  }
  if (route === '/files') return { key: `mock/${crypto.randomUUID()}/tep-dinh-kem.pdf` }
  if (route === '/requests') {
    const { processId, values } = body as { processId: string; values: Record<string, unknown> }
    const created = F.created(processId, values)
    const id = created.id + receiptEvents.size
    const row = { ...created, id, owner: user.preferred_username, process_instance_id: 'pi-new-' + id }
    state.requests.unshift({
      ...row, title: String(row.title), process: F.processes.find(p => p.key === row.process_key)?.name ?? row.process_key,
      amount: null, status: 'Hồ sơ đang được xử lý', running: true, done: false, escalation: null, revisions: [],
      taskId: null, waitingSince: null, overdue: false, guidance: requestGuidance({}, { initiator: row.owner }, null),
    })
    receiptEvents.set(row.process_instance_id, { at: row.created_at, text: 'Gửi đề nghị' })
    sentNow.set(row.process_instance_id, { sent: F.details(row.process_key, values), resend: F.resendOf(row.process_key, values as Record<string, string>) })
    return row
  }
  if (route === '/tasks/batch') {
    const result = F.batch(state.tasks, (body as { ids: string[] }).ids)
    state.tasks = state.tasks.filter((t) => !result.done.includes(t.id))
    for (const id of result.done) finished.add(id)
    return result
  }
  if (/^\/tasks\/[\w-]+\/clarification$/.test(route)) return F.clarification(route.split('/')[2])
  if (/^\/tasks\/[\w-]+$/.test(route)) {
    const id = route.split('/')[2]
    needReason((body as { values?: Record<string, unknown> } | undefined)?.values)
    const request = state.requests.find(r => r.taskId === id && r.owner === user.preferred_username)
    if (request && state.tasks.some(t => t.id === id && t.mode === 'supplement')) {
      request.taskId = null
      request.comment = undefined
      request.running = true
      Object.assign(request, { waitingSince: null, overdue: false })
      request.status = 'Hồ sơ đang được xử lý'
      request.guidance = requestGuidance({}, { initiator: request.owner }, null)
      receiptEvents.set(request.process_instance_id, { at: new Date().toISOString(), text: 'Bổ sung hồ sơ' })
    }
    if (finished.has(id!)) throw apiError(409, { code: 'TASK_CLOSED', message: 'Việc này đã được xử lý hoặc không còn chờ duyệt' })
    finished.add(id!)
    const row = state.tasks.find((t) => t.id === id), decision = (body as { values?: { decision?: string } } | undefined)?.values?.decision
    if (row && decision) decidedNow.unshift({ processInstanceId: samples.some((s) => s.row.id === id) ? 'ho-so-' + id : F.taskDetail(id!).processInstanceId, process: row.process!, title: row.title!, initiatorName: row.initiatorName ?? null, amount: samples.some((s) => s.row.id === id) ? null : F.taskDetail(id!).amount, decision, decidedAt: new Date().toISOString(),
      waitingFor: decision === 'tu-choi' ? null : decision === 'duyet' ? 'Đang xử lý tự động' : 'Bổ sung hồ sơ', holder: null, withSender: decision === 'bo-sung', ahead: decision === 'duyet' ? [{ name: 'Cấp phiếu phê duyệt' }] : [], ending: decision === 'tu-choi' ? 'Từ chối' : null, endedAt: decision === 'tu-choi' ? new Date().toISOString() : null, escalation: null, issueError: null, paper: decision === 'duyet' ? 'issuing' : null, href: null })
    state.tasks = state.tasks.filter((t) => t.id !== id)
    return { ok: true }
  }
  if (/^\/documents\/[\w-]+\/cap-lai$/.test(route)) {
    const doc = state.documents.find((d) => d.id === route.split('/')[2])!, letter = doc.process_key === 'xac-nhan-sinh-vien'
    if (get) return { fields: letter ? [{ id: 'title', name: 'Mục đích cụ thể', type: 'string', required: true, value: 'Vay vốn học kỳ 1' }] : [],
      note: `Không sửa được ở đây: ${letter ? 'Loại giấy, Ghi chú cho phòng CTSV' : 'Nội dung, Số tiền (đồng)'}, vì đây là nội dung đã được duyệt. Muốn đổi, hãy gửi đề nghị mới để được duyệt lại.` }
    const made = { ...doc, id: crypto.randomUUID(), status: 'hop-le', can_revoke: true, can_reissue: false, issued_at: new Date().toISOString(), replaces: doc.id, reissue_note: (body as { ghiChu: string }).ghiChu, revoked_at: null, revoke_reason: null, revoked_by: null, revoked_by_name: undefined }
    Object.assign(doc, { can_reissue: false, replaced_by: made.id })
    state.documents.unshift(made)
    return { id: made.id }
  }
  if (/^\/documents\/[\w-]+\/revoke$/.test(route)) {
    const doc = state.documents.find((d) => d.id === route.split('/')[2])!
    Object.assign(doc, { status: 'da-thu-hoi', can_revoke: false, can_reissue: true, revoked_at: new Date().toISOString(),
      revoke_reason: `${(body as { loai: string; ghiChu: string }).loai}: ${(body as { loai: string; ghiChu: string }).ghiChu}`, revoked_by: user.preferred_username, revoked_by_name: user.name })
    return { ok: true }
  }
  if (route === '/admin/processes/preview') {
    if (params.has('slowPreview')) await new Promise((r) => setTimeout(r, 1500))
    const refusal = F.uploadRefusal(who, (body as { files: { name: string; content: string }[] }).files)
    if (refusal) throw new Error(refusal)
    if ((body as { files: { name: string; content: string }[] }).files.some((f) => f.content.includes('<scriptTask'))) return F.uploadPreviewInvalid()
    const key = F.uploadedKey((body as { files: { name: string; content: string }[] }).files)
    const version = state.versions[key] ?? B.adminRows(who).find((r) => r.key === key)?.version
    return { ...F.uploadPreview(key), replaces: version ? { version, running: 0 } : null }
  }
  if (route === '/admin/processes') {
    const refusal = F.uploadRefusal(who, (body as { files: { name: string; content: string }[] }).files)
    if (refusal) throw new Error(refusal)
    if (params.has('deployFail')) throw new Error('Flowable từ chối BPMN: thử nghiệm')
    return { key: F.uploadedKey((body as { files: { name: string; content: string }[] }).files), deploymentId: 'dep-1', decisions: ['quyTrinhMoi_dieuKien__0123456789abcdef0123456789abcdef'], specStripped: params.has('stripped') ? B.STRIPPED : null }
  }
  if ((route.startsWith('/admin/builder/') || route.startsWith('/admin/canvas/')) && !F.isAdmin(who)) throw apiError(403, { message: F.NOT_ADMIN })
  if (route.startsWith('/admin/canvas/')) return canvasRoute(route, method, body as Record<string, unknown> | undefined)
  if (get && route === '/admin/canvas-readiness') {
    if (!F.isAdmin(who)) throw apiError(403, { message: F.NOT_ADMIN })
    return readiness()
  }
  if (get && route === '/admin/builder/catalog') return B.catalog()
  if (route === '/admin/builder/suggest') {
    if (params.has('llmDown')) throw apiError(503, { message: 'Trợ lý AI đang không khả dụng' })
    // ?aiCham=<ms>: each part takes that long, as a real model does, to see the card while the AI works.
    if (params.has('aiCham')) await new Promise((r) => setTimeout(r, Number(params.get('aiCham')) || 3000))
    const answer = B.suggestAnswer((body as { part: number }).part)
    // The pack screen sends the groups it will create: as the real model, draw the proposal's own name and put its approval
    // step on the first of them (the head of the unit), so a card arrives as it would for real.
    const pending = (body as { pendingRoles?: { ma: string }[] }).pendingRoles ?? []
    if (!pending.length) return answer
    const name = String((body as { description?: string }).description ?? '').split(':')[0].trim() || answer.spec.name
    const spec = { ...answer.spec, name, description: name, approvals: answer.spec.approvals.map((a) => ({ ...a, group: [pending[0].ma] })) }
    return { ...answer, spec, openErrors: 0 }
  }
  if (route.startsWith('/admin/goi/')) return goiRoute(route, body as { files?: { name: string; content: string }[] })
  if (route === '/units' || route.startsWith('/units/')) return unitsRoute(route, method, body as Record<string, unknown>)
  if (route === '/role-admin' || route.startsWith('/role-admin/')) return roleAdminRoute(route, method, body as Record<string, unknown>)
  if (route === '/users' || route.startsWith('/users/')) return usersRoute(route, method, body as Record<string, unknown>, query)
  if (route === '/admin/plugins' || route.startsWith('/admin/plugins/')) return pluginRoute(route, method, body as Record<string, unknown>)
  if (get && route === '/admin/status') {
    if (!F.USERS[who].realm_access.roles.includes('quan-tri-he-thong')) throw apiError(403, { message: F.NOT_SYSTEM_ADMIN })
    // ?hong=workflow,ai puts those services down; ?tai= says the AI model is still being fetched; ?choGhi= leaves messages and decisions behind.
    const down = (params.get('hong') ?? '').split(','), s = F.systemStatus()
    return { ...s, services: s.services.map((x) => (down.includes(x.id) ? { ...x, ok: false, note: 'Không phản hồi trong 3 giây' } : params.has('tai') && x.id === 'ai' ? { ...x, ok: false, note: 'Đang tải model qwen3:4b' } : x)),
      ...params.has('choGhi') && { webhook: { ...s.webhook, on: true, failed: 3, pending: 1 }, hopDen: { ...s.hopDen, pending: 2, oldestAt: now(-D / 12) } } }
  }
  throw new Error(`Chưa có dữ liệu giả cho ${method} ${path}`)
}

// As server/ekg/bai-hoc-routes.ts: the administrator's choices (hide, applied rule) are kept per process in `state`. A
// reviewer of a process reads its lessons (Vướng mắc); only an administrator acts on them.
// The bulletin's buttons as the BFF checks them: the item must be in the reader's bulletin, hand-over and "đã kiểm tra" are
// for the leaders, a reason is 3 to 500 characters, the person handed to is one of the suggested.
function banTinRoute(route: string, method: string, query: string, body: Record<string, unknown> | undefined): unknown {
  const key = method === 'GET' ? new URLSearchParams(query).get('key') : body?.key
  if (route === '/ban-tin/da-kiem-tra/hoan-tac') {
    if (!state.checked.delete(String(key))) throw apiError(404, { message: 'Chỉ người đã đánh dấu hoàn tác được, trong cùng ngày' })
    return { ok: true }
  }
  const item = F.banTin(who, { checked: [...state.checked.values()] }).items.find((i) => i.key === key)
  if (!item) throw apiError(404, { message: 'Mục này không còn trong bản tin của bạn' })
  const leader = F.USERS[who].realm_access.roles.includes('ban-giam-doc')
  const reason = () => {
    const n = String(body?.lyDo ?? '').trim().length
    if (n < 3 || n > 500) throw apiError(422, { message: 'Hãy ghi lý do (3 đến 500 ký tự)' })
  }
  if (route === '/ban-tin/nhac') {
    if (item.code !== 'overdue') throw apiError(422, { message: 'Mục này không có hồ sơ đang chờ' })
    // This installation has no chat unless ?chat=1.
    const kenh = params.has('chat') ? 'Mattermost' : null
    const said = (n: number, who: { ten: string }[]) => `Bạn đã nhắc ${who.map((r) => r.ten).join(', ')} về ${n} hồ sơ quá hạn. Lời nhắc đã hiện trên việc của họ${kenh ? ' và đang được gửi qua Chat' : ''}.`
    // Mock scenarios via query param (?nhac=mixed|none|multi7) for deterministic UI review without sending real DMs.
    const mode = params.get('nhac')
    if (mode === 'none' || (who === 'tp' && !mode)) {
      if (method === 'GET') return { nguoiNhan: [], daNhac: [], kenh }
      return {
        daGui: 0, trangThai: 'khong-co-nguoi-nhan', soHoSo: 0, daNhacTruocDo: 0, kenh,
        nguoiNhan: [], daNhac: [], thongBao: 'Không có người duyệt nào khác để nhắc.',
      }
    }
    const receivers = mode === 'multi7'
      ? [{ username: 'tp.mkt', ten: 'Hoàng Thu Hà', soHoSo: 5 }, { username: 'tp.kho', ten: 'Ngô Thị Lan', soHoSo: 2 }]
      : [{ username: 'tp.hcth', ten: 'Nguyễn Thị Minh', soHoSo: item.facts?.count as number ?? 2 }]
    if (method === 'GET') return state.reminded.has(item.key) ? { nguoiNhan: [], daNhac: receivers, kenh } : { nguoiNhan: receivers, daNhac: [], kenh }
    if (state.reminded.has(item.key)) {
      return {
        daGui: 0, trangThai: 'da-nhac-hom-nay', soHoSo: 0, daNhacTruocDo: receivers.length, kenh,
        nguoiNhan: [], daNhac: receivers, thongBao: `Hôm nay ${receivers.map((r) => r.ten).join(', ')} đã được nhắc rồi.`,
      }
    }
    state.reminded.add(item.key)
    if (mode === 'mixed') {
      return {
        daGui: 1, trangThai: 'da-xep-hang-mot-phan', soHoSo: 5, daNhacTruocDo: 1, kenh,
        nguoiNhan: [{ username: 'tp.mkt', ten: 'Hoàng Thu Hà', soHoSo: 5 }],
        daNhac: [{ username: 'tp.kho', ten: 'Ngô Thị Lan', soHoSo: 2 }],
        thongBao: `${said(5, [{ ten: 'Hoàng Thu Hà' }])} Hôm nay Ngô Thị Lan đã được nhắc rồi.`,
      }
    }
    const soHoSo = mode === 'multi7' ? 7 : (item.facts?.count as number ?? 2)
    return {
      daGui: receivers.length, trangThai: 'da-xep-hang', soHoSo, daNhacTruocDo: 0, kenh,
      nguoiNhan: receivers, daNhac: [],
      thongBao: said(soHoSo, receivers),
    }
  }
  if (route === '/ban-tin/giao-tam') {
    if (!leader) throw apiError(403, { message: 'Chỉ Ban Giám đốc được giao tạm' })
    if (item.code !== 'overdue') throw apiError(422, { message: 'Mục này không có hồ sơ đang chờ' })
    const found = F.banTinGiaoTam(state.given)
    // ?giao=tung: nobody fits both requests, so they are handed over one by one.
    if (params.get('giao') === 'tung') found.goiY = found.goiY.map((p, i) => ({ ...p, viec: [found.viec[i % 2]!.id] }))
    if (method === 'GET') return found
    reason()
    if (!found.goiY.some((p) => p.username === body!.username)) throw apiError(422, { message: 'Hãy chọn một người trong danh sách gợi ý' })
    const ids = new Set<string>(body!.viec as string[] ?? [])
    if (!ids.size || [...ids].some((id) => !found.viec.some((v) => v.id === id))) throw apiError(422, { message: 'Hãy chọn hồ sơ trong mục này' })
    if ([...ids].some((id) => !found.goiY.find((p) => p.username === body!.username)!.viec.includes(id))) throw apiError(422, { message: 'Người này đã gửi một hồ sơ bạn chọn nên không tự quyết định được. Hãy chọn người khác' })
    for (const id of ids) state.given[id] = { ten: found.goiY.find((p) => p.username === body!.username)!.ten, luc: new Date().toISOString() }
    return { daGiao: ids.size }
  }
  if (route === '/ban-tin/da-kiem-tra' && method === 'POST') {
    if (!leader) throw apiError(403, { message: 'Chỉ Ban Giám đốc được đánh dấu đã kiểm tra' })
    reason()
    if (!item.leadersOnly) throw apiError(422, { message: 'Chỉ đánh dấu được mục dành riêng cho Ban Giám đốc' })
    state.checked.set(item.key, { key: item.key, luc: new Date().toISOString(), lyDo: String(body!.lyDo).trim() })
    return { ok: true }
  }
  throw apiError(404, { message: 'Không tìm thấy' })
}

function baiHocRoute(route: string, method: string, query: string, body: Record<string, unknown> | undefined): unknown {
  if (route === '/bai-hoc/canh-bao') return F.canhBao(new URLSearchParams(query).get('processId') ?? '')
  if (!F.isAdmin(who) && (method !== 'GET' || !F.insightProcesses(who).length)) throw apiError(403, { message: F.NOT_ADMIN })
  const view = (key: string | null | undefined) => {
    const answer = F.baiHoc(key, F.isAdmin(who))
    const mine = state.baiHoc[answer.quyTrinh] ?? {}
    return { ...answer, items: answer.items.map((l) => ({ ...l, ...mine[l.ma] })) }
  }
  if (method === 'GET') {
    const key = new URLSearchParams(query).get('quyTrinh')
    if (route === '/bai-hoc/ho-so') return F.baiHocHoSo(view(key).items.find((l) => l.ma === new URLSearchParams(query).get('ma'))?.requests ?? 0)
    if (key && !F.BAI_HOC_PROCESSES.some((p) => p.key === key)) throw apiError(404, { message: 'Không tìm thấy quy trình này' })
    return empty ? { processes: [], quyTrinh: null, quanTri: false, fields: null, reasonsTable: false, items: [] } : view(key)
  }
  const item = view(body?.quyTrinh as string | undefined).items.find((l) => l.ma === body?.ma)
  if (!F.BAI_HOC_PROCESSES.some((p) => p.key === body?.quyTrinh) || !item) throw apiError(404, { message: 'Không tìm thấy lý do này' })
  // K5: the assistant's change; the attachment made required, or added to the form that has none.
  if (route === '/bai-hoc/de-xuat') return { deXuat: { ...(F.BAI_HOC_FIELDS[body!.quyTrinh as string] ? { loai: 'muc_moi', kieu: 'file' } : { loai: 'sua_muc', muc: 'attachment' }), ten: 'Tệp đính kèm', batBuoc: true,
    goiY: 'Kèm báo giá của ít nhất hai nhà cung cấp', lyDo: `${item.requests} đề nghị trong 12 tháng bị trả lại vì "${item.text}". Bắt buộc kèm báo giá ngay từ lúc gửi thì người duyệt không phải trả lại.`, boi: 'ai' },
    version: state.versions[body!.quyTrinh as string] ?? 1 }
  const mine = (state.baiHoc[body!.quyTrinh as string] ??= {})
  if (route === '/bai-hoc/an') mine[body!.ma as string] = { ...mine[body!.ma as string], hidden: body!.an === true }
  else if (route === '/bai-hoc/luat') {
    if (state.versions[body!.quyTrinh as string] !== undefined && state.versions[body!.quyTrinh as string] !== body!.version) throw apiError(409, { message: 'Bản đang dùng chưa có quy tắc này' })
    mine[body!.ma as string] = { ...mine[body!.ma as string], rule: { text: body!.text as string, category: body!.category as string | null, min: body!.min as number | null, version: body!.version as number, by: user.preferred_username, at: new Date().toISOString() } }
  } else throw new Error(`Chưa có dữ liệu giả cho ${method} ${route}`)
  return { item: view(body!.quyTrinh as string).items.find((l) => l.ma === body!.ma) }
}

// The pack screen: a small pack, three suggestions, an install that answers at once. Nothing here is kept.
// ?daCo=1: the organisation is already in the system, so every unit and person is an update.
// The two lists as they were chosen, read simply: the server's reader (goi/parse.ts) needs node modules the browser does not have.
function readPack(files: { name: string; content: string }[]) {
  const rows = (name: string) => (files.find((f) => f.name === name)?.content.replace(/^\uFEFF/, '').split(/\r?\n/).slice(1).filter((l) => l.trim()) ?? []).map((l) => l.split(/[;,]/).map((c) => c.trim()))
  const units = rows('don-vi.csv').filter((r) => r[1]).map(([ma, ten, truong = '']) => ({ ma: ma!, ten: ten!, truong }))
  const people = rows('nhan-vien.csv').filter((r) => r[1]).map(([ma, hoTen, donVi = '', chucVu = '']) => ({ ma: ma!, hoTen: hoTen!, donVi, chucVu, roles: [] }))
  return { units, people, budgets: rows('dinh-muc.csv').map(([donVi, a, b]) => ({ donVi: donVi!, hanMuc: Number(a), nguong: Number(b) })), problems: people.flatMap((p, i) => (units.some((u) => u.ma === p.donVi) ? [] : [`nhan-vien.csv dòng ${i + 2}: không có đơn vị ${p.donVi}`])) }
}
function goiRoute(route: string, body?: { files?: { name: string; content: string }[] }): unknown {
  const status = params.has('daCo') ? 'update' : 'new'
  const pack = readPack(body?.files ?? [])
  if (route === '/admin/goi/xem-truoc' && (pack.units.length || pack.problems.length) && body?.files?.some((f) => f.content.includes('\n'))) return {
    ok: !pack.problems.length, problems: pack.problems, warnings: [], org: null, units: pack.units.map((u) => ({ ...u, status })), people: pack.people.map((p) => ({ ...p, status })),
    budgets: pack.budgets, sources: [], processes: [], hasDescription: false, roles: [],
  }
  if (route === '/admin/goi/cai' && pack.people.length) return { ok: true, done: [`Đơn vị: ${pack.units.length}`, `Nhân sự: ${pack.people.length}`], accounts: pack.people.map((p) => ({ ma: p.ma, hoTen: p.hoTen, matKhau: 'mau2-mau3-mau4' })) }
  if (route === '/admin/goi/xem-truoc') return {
    ok: true, problems: [], warnings: [], org: { orgName: 'Công ty Mẫu', current: 'PlacetFlow' },
    units: [{ ma: 'hc', ten: 'Hành chính', truong: 'an', status }], people: [{ ma: 'an', hoTen: 'An', donVi: 'hc', chucVu: 'Trưởng phòng', roles: [], status }],
    budgets: [{ donVi: 'hc', hanMuc: 100000000, nguong: 5000000 }], sources: [], processes: [], hasDescription: true,
    roles: [{ ma: 'truong-hc', ten: 'Trưởng Hành chính', phong_ban: 'Hành chính' }],
  }
  if (route === '/admin/goi/de-xuat') return {
    processes: ['Đề nghị mua sắm', 'Xin nghỉ phép', 'Tạm ứng công tác'].map((ten) => ({ ten, lyDo: `${ten} xảy ra hằng tuần`, nguoiDuyet: 'Trưởng Hành chính', moTaVe: `${ten}: người gửi điền, trưởng phòng duyệt` })),
    notes: ['Nên có thêm một người duyệt cấp trên cho khoản trên 5 triệu'],
  }
  if (route === '/admin/goi/cai') return { ok: true, done: ['Đơn vị: 1', 'Nhân sự: 1'], accounts: [{ ma: 'an', hoTen: 'An', matKhau: 'bi-mat-1' }] }
  throw new Error(`Chưa có dữ liệu giả cho ${route}`)
}

// As server/canvas/routes.ts, on the designer's sample specs written by the builder. The view-only sample stays view-only.
function canvasRoute(route: string, method: string, body?: Record<string, unknown>): unknown {
  const latest = (key: string): number | null => state.versions[key] ?? (B.specRefusal(key, who) ? null : B.specAnswer(key)?.version ?? null)
  if (method === 'GET' && route.startsWith('/admin/canvas/process/')) {
    const key = decodeURIComponent(route.split('/')[4])
    const refusal = B.specRefusal(key, who)
    if (refusal) throw refusal
    const answer = B.specAnswer(key)!
    const spec = answer.spec ?? B.specAnswer('de-nghi-mua-sam')!.spec!
    const pkg = build({ ...spec, key }, SOURCES)
    const [bpmn, ...dmns] = packageFiles(key, pkg)
    const { graph, diagram } = packageToGraph({ bpmn: bpmn.xml, dmns }, { sources: SOURCES, templates: availableTemplates() })
    graph.process.keySource = 'deployed'
    if (!answer.spec) graph.viewOnly = { reasons: [answer.viewOnlyReason!] }
    return { graph, diagram, version: latest(key), running: answer.running }
  }
  // As the server: from-spec writes the graph from the assistant's spec, and maps each note to its block.
  if (route === '/admin/canvas/from-spec') {
    const graph = specToGraph(normalizeSpec(body!.spec as Partial<ProcessSpec>), { sources: SOURCES, skip: [] })
    const shape = checkGraphShape(graph)
    if (!shape.ok) throw apiError(400, { message: 'Quy trình này quá lớn để soạn ở đây, hãy bớt bước hoặc quy tắc', findings: shape.findings })
    return { graph, notes: (body!.notes as { step: number; code: string; params: Record<string, unknown> }[] ?? []).map((n) => ({ node: blockOf(graph, n), code: n.code, params: n.params })), aiCriteria: body!.aiCriteria ?? [] }
  }
  // As the server: a template opens as a new draft, so its process key is empty.
  if (method === 'GET' && route === '/admin/canvas/templates') return [{ id: 'de-nghi-mua-sam', name: 'Mua sắm', description: 'Đề nghị mua hàng, trưởng nhóm duyệt rồi mới đặt.' }]
  if (method === 'GET' && route.startsWith('/admin/canvas/templates/')) {
    if (decodeURIComponent(route.split('/')[4]) !== 'de-nghi-mua-sam') throw apiError(404, { message: 'Không tìm thấy mẫu' })
    const out = canvasRoute('/admin/canvas/process/de-nghi-mua-sam', 'GET') as { graph: CanvasGraph; diagram: unknown }
    out.graph.process.key = ''
    out.graph.process.keySource = 'name'
    return { graph: out.graph, diagram: out.diagram }
  }
  if (route === '/admin/canvas/import') return importRoute(body!.files as { name: string; content: string }[])
  if (route === '/admin/canvas/remap') return { graph: remapGraph(body!.graph as CanvasGraph, body!.mapping as Record<string, string | null>) }
  const p = prepareCanvas(body!.graph as CanvasGraph, body!.baseVersion as number | null ?? null, (body!.pendingRoles as { ma: string }[] | undefined) ?? [])
  if (route === '/admin/canvas/try') {
    if (p.findings.some((f) => f.severity === 'error')) throw apiError(400, { message: 'Bản thiết kế còn lỗi, hãy sửa rồi thử lại', findings: p.findings })
    return simulate(p.graph, body!)
  }
  if (route === '/admin/canvas/try-batch') {
    return { results: (body!.runs as Record<string, unknown>[]).map(run => simulate(p.graph, run)) }
  }
  if (route === '/admin/canvas/export') {
    if (p.findings.some((f) => f.severity === 'error')) throw apiError(400, { message: 'Bản thiết kế còn lỗi, hãy sửa rồi thử lại', findings: p.findings })
    const files = packageFiles(p.key, graphToPackage(p.graph, { sources: SOURCES }))
    return new Blob([zipStore(files.map((f) => ({ name: f.name, data: f.xml }))) as BlobPart], { type: 'application/zip' })
  }
  if (route === '/admin/canvas/check') {
    const yours = p.status === 'yours'
    const version = latest(p.key)
    return { graph: p.graph, findings: p.findings, dataMap: p.dataMap, keyStatus: p.status, replaces: yours ? { version, running: 3 } : null, renamed: null }
  }
  if (route === '/admin/canvas/deploy') {
    if (p.findings.some((f) => f.severity === 'error')) throw apiError(400, { message: 'Bản thiết kế còn lỗi, hãy sửa rồi thử lại', findings: p.findings })
    if (p.status === 'other') throw apiError(403, { message: 'Quy trình này do nhóm khác quản lý' })
    const deployed = latest(p.key)
    if (params.has('stale') && state.versions[p.key] === undefined && deployed !== null) state.versions[p.key] = deployed + 1
    if (latest(p.key) !== body!.baseVersion) throw apiError(409, B.conflictBody(latest(p.key)))
    state.versions[p.key] = (body!.baseVersion as number ?? 0) + 1
    return { key: p.key, version: state.versions[p.key] }
  }
  throw new Error(`Chưa có dữ liệu giả cho ${method} ${route}`)
}
// shortcut: copies of server/canvas/routes.ts blockOf and server/canvas/zip.ts zipStore. Both modules reach server/workflow/deploy.ts, which imports
// node:fs and node:crypto at load, so it cannot load in the browser; import them instead once blockOf and FILE_NAME live in node-free modules.
function blockOf(graph: CanvasGraph, { step, code, params }: { step: number; code: string; params: Record<string, unknown> }): string | null {
  const first = (pred: (x: CanvasNode) => boolean): string | null => graph.nodes.find(pred)?.id ?? null
  if (step === 2) return first((x) => x.kind === 'start')
  if (step === 3) return first((x) => x.kind === 'lookup')
  if (step === 4) {
    const byId = new Map(graph.nodes.map((n) => [n.id, n]))
    const reasons = (n: CanvasNode) => n.kind === 'rule' && graph.tables.find((t) => t.key === n.props.table)?.role === 'reasons'
    const seen = new Set<string>()
    for (const queue = [graph.nodes.find((n) => n.kind === 'start')?.id]; queue.length;) {
      const id = queue.shift()
      if (id === undefined || seen.has(id)) continue
      seen.add(id)
      if (byId.get(id) && reasons(byId.get(id)!)) return id
      queue.push(...graph.edges.filter((e) => e.source === id).map((e) => e.target))
    }
    return null
  }
  if (step === 5) return typeof params.name === 'string' ? first((x) => (x.kind === 'approval' || x.kind === 'approvalTask') && x.name === params.name) : null
  if (step === 6) return first((x) => (code === 'no_template' ? x.kind === 'issue' || x.kind === 'issueTask' : x.kind === 'screening'))
  return null
}
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc32 = (bytes: Uint8Array): number => { let c = 0xffffffff; for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
function zipStore(files: { name: string; data: string }[]): Uint8Array {
  const enc = new TextEncoder()
  const entries = files.map(({ name, data }) => { const bytes = enc.encode(data); return { name: enc.encode(name), bytes, crc: crc32(bytes) } })
  const out = new Uint8Array(entries.reduce((n, e) => n + e.bytes.length + 2 * e.name.length + 76, 22))
  const v = new DataView(out.buffer)
  let p = 0
  const u16 = (x: number) => { v.setUint16(p, x, true); p += 2 }
  const u32 = (x: number) => { v.setUint32(p, x, true); p += 4 }
  const put = (b: Uint8Array) => { out.set(b, p); p += b.length }
  const offsets = entries.map((e) => {
    const off = p
    u32(0x04034b50); u16(20); u16(0x0800); u16(0); u16(0); u16(0x0021)
    u32(e.crc); u32(e.bytes.length); u32(e.bytes.length); u16(e.name.length); u16(0)
    put(e.name); put(e.bytes)
    return off
  })
  const cdStart = p
  entries.forEach((e, i) => {
    u32(0x02014b50); u16(20); u16(20); u16(0x0800); u16(0); u16(0); u16(0x0021)
    u32(e.crc); u32(e.bytes.length); u32(e.bytes.length); u16(e.name.length)
    u16(0); u16(0); u16(0); u16(0); u32(0); u32(offsets[i])
    put(e.name)
  })
  const cdSize = p - cdStart
  u32(0x06054b50); u16(0); u16(0); u16(entries.length); u16(entries.length); u32(cdSize); u32(cdStart); u16(0)
  return out
}

// Fixed numbers with one ⚠ of each kind the card can show (a unit with no head, people with no unit, a role nobody holds).
// ?nhomTrong=<ma>: nobody is in that group either.
function readiness() {
  const roles = B.catalog().roles, none = roles.filter((r) => r.ma === params.get('nhomTrong')).map(({ ma, ten }) => ({ ma, ten }))
  return {
    units: 5, unitsWithoutHead: [{ ma: 'kho', ten: 'Kho' }], usersWithoutUnit: 2, rolesWithoutHolder: [{ ma: 'thu-quy', ten: 'Thủ quỹ' }, ...none],
    myGroups: roles.filter((r) => r.ma !== 'quan-tri-quy-trinh' && user.realm_access.roles.includes(r.ma)).map((r) => r.ma),
    canManageOrg: user.realm_access.roles.includes('quan-tri-he-thong'),
  }
}
// The same organization as readiness(), as the check reads it.
function organization() {
  const { units, unitsWithoutHead, usersWithoutUnit, rolesWithoutHolder } = readiness(), roles = B.catalog().roles, empty = new Set(rolesWithoutHolder.map((r) => r.ma))
  return { roles, holders: Object.fromEntries(roles.map((r) => [r.ma, empty.has(r.ma) ? 0 : 1])), usersWithoutUnit,
    units: [...unitsWithoutHead.map((u) => ({ ...u, head: null })), ...Array.from({ length: units - unitsWithoutHead.length }, (_, i) => ({ ma: `dv${i}`, ten: `Đơn vị ${i}`, head: 'ban-giam-doc' }))] }
}
// The real reader on the files; nothing is unresolved except one made-up group when a file name holds "lien-truong".
function importRoute(files: { name: string; content: string }[]) {
  const bpmn = files.find((f) => f.name.endsWith('.bpmn20.xml'))
  if (!bpmn) throw apiError(400, { message: 'Gói cần đúng một tệp .bpmn20.xml' })
  const dmns = files.filter((f) => f.name.endsWith('.dmn')).map((f) => ({ name: f.name, xml: f.content }))
  const { graph: read, diagram } = packageToGraph({ bpmn: bpmn.content, dmns }, { sources: SOURCES, templates: availableTemplates() })
  if (read.viewOnly) return { graph: read, diagram }
  const graph = prepareGraph(read, { sources: SOURCES })
  const human = graph.nodes.find((n) => ['approval', 'approvalTask', 'staff'].includes(n.kind) && (n.props as { groups?: string[] }).groups?.length) as (CanvasNode & { props: { groups: string[] } }) | undefined
  if (human && files.some((f) => f.name.includes('lien-truong'))) {
    human.props.groups = ['nhom-lien-truong', ...human.props.groups.slice(1)]
    graph.imports = { unresolved: [{ id: 'u1', kind: 'group', value: 'nhom-lien-truong', lookup: null, uses: [{ node: human.id, path: 'props.groups' }], mappedTo: null }] }
  }
  return { graph, diagram }
}
// pendingRoles: groups a pack will create, accepted as the server does (server/canvas/routes.ts).
function prepareCanvas(input: CanvasGraph, baseVersion: number | null, pendingRoles: { ma: string }[] = []) {
  const shape = checkGraphShape(input)
  if (!shape.ok) throw apiError(400, { message: 'Bản nháp không đúng định dạng, hãy tải lại trang', findings: shape.findings })
  const graph = prepareGraph(baseVersion === null ? input : { ...input, process: { ...input.process, keySource: 'deployed' } }, { sources: SOURCES })
  const key = graph.process.key
  const refusal = key ? B.specRefusal(key, who) : apiError(404, {})
  const status = !refusal ? 'yours' : refusal.status === 404 ? 'new' : 'other'
  const { findings: found, dataMap } = checkGraph(graph, { sources: SOURCES, templates: availableTemplates(), plugins: new Map(B.pluginManifests.map((p) => [`plugin.${p.id}.v${Number(p.version.split('.')[0])}`, p])), roles: [...B.catalog().roles.map((r) => r.ma), ...pendingRoles.map((r) => r.ma)], callerGroups: user.realm_access.roles, isNewKey: status === 'new' })
  const findings = perStep(graph, [...found, ...orgFindings(graph, organization(), labelCtx({ sources: SOURCES, roleList: B.catalog().roles, terms: {} }))])
  if (baseVersion === null && (status === 'other' || (status === 'yours' && graph.process.keySource === 'name'))) findings.push({ severity: 'error', code: 'key-taken', message: 'Tên này trùng một quy trình đã có' })
  return { graph, key, status, findings, dataMap }
}

// As the BFF: 20 a page, q matches username, name or email without accents, unit, role and state narrow the list; only quan-tri-he-thong; own lock and own admin role are refused.
function usersRoute(route: string, method: string, body: Record<string, unknown>, query: string): unknown {
  if (!F.USERS[who].realm_access.roles.includes('quan-tri-he-thong')) throw apiError(403, { message: F.NOT_SYSTEM_ADMIN })
  const [, , id, action] = route.split('/')
  if (method === 'GET') {
    const sp = new URLSearchParams(query)
    const words = plain(sp.get('q') ?? '').split(/\s+/).filter(Boolean)
    const unit = sp.get('unit'), role = sp.get('role'), only = sp.get('state')
    const all = state.users.filter((u) => { const hay = plain(`${u.lastName} ${u.firstName} ${u.username} ${u.email}`)
      return words.every((w) => hay.includes(w)) && (unit === null || (u.unit ?? '') === unit) && (!role || u.roles.includes(role)) && (only !== 'locked' || !u.enabled) && (only !== 'admin' || u.full || u.roles.some((r) => ADMIN_ROLES.includes(r))) })
    const from = ((Number(sp.get('page')) || 1) - 1) * 20
    return { rows: all.slice(from, from + 20), total: all.length }
  }
  if (method !== 'GET' && action !== 'enabled' && action !== 'password' && !(body.email as string | undefined)?.trim()) throw apiError(400, { message: 'Dữ liệu chưa hợp lệ' }) // the BFF requires an email
  // As the BFF: unit/title are checked before anything is written; managed unit roles in the body are ignored.
  const managed = new Set(state.units.filter((u) => !u.locked && u.role).map((u) => u.role))
  const staff = (current: boolean): Partial<Pick<F.MockManagedUser, 'unit' | 'title'>> => {
    if (body.unit === undefined) return {}
    if (body.unit === null) {
      if (current) throw apiError(400, { message: 'Người đã có hồ sơ chỉ chuyển được sang đơn vị khác, không bỏ trống được' })
      return {}
    }
    if (!state.units.some((u) => u.ma === body.unit)) throw apiError(400, { message: 'Đơn vị không tồn tại' })
    if (!(body.title as string | undefined)?.trim() || (body.title as string).length > 100) throw apiError(400, { message: 'Dữ liệu chưa hợp lệ' })
    return { unit: body.unit as string, title: (body.title as string).trim() }
  }
  if (method === 'POST' && !id) {
    if (state.users.some((u) => u.username === body.username || u.email === body.email)) throw apiError(409, { message: 'Tên đăng nhập hoặc email đã được dùng' })
    const { unit, title, firstPassword, ...rest } = body
    const user: F.MockManagedUser = { id: `u-${crypto.randomUUID()}`, enabled: true, ...rest as { username: string; firstName: string; lastName: string; email: string }, roles: (body.roles as string[]).filter((r) => !managed.has(r)), unit: null, title: '', full: false, hasPassword: !!firstPassword && params.get('fail') !== 'first-password', ...staff(false) }
    state.users.push(user)
    if (params.get('fail') === 'create-lost') throw noAnswer(true) // ?fail=create-lost: made, and the answer lost on the way
    const { unit: _, title: __, full: ___, hasPassword, ...made } = user
    return firstPassword ? { ...made, password: hasPassword ? 'm4kt-7xqe-hd2p' : null } : made // ?fail=first-password: made without one
  }
  const user = state.users.find((u) => u.id === id)
  if (!user) throw apiError(404, { message: 'Không tìm thấy người dùng' })
  const self = user.id === userSub
  if (method === 'PUT') {
    const had = body.had as string[] ?? user.roles, sentRoles = body.roles as string[]
    const roles = [...sentRoles.filter((r) => !managed.has(r) && !had.includes(r) && !user.roles.includes(r)), ...user.roles.filter((r) => managed.has(r) || !had.includes(r) || sentRoles.includes(r))]
    if (self && !roles.includes('quan-tri-he-thong')) throw apiError(400, { message: SELF })
    const rec = staff(!!user.unit)
    if (rec.unit && rec.unit !== user.unit) for (const u of state.units) u.members += Number(u.ma === rec.unit) - Number(u.ma === user.unit)
    return Object.assign(user, { firstName: body.firstName as string, lastName: body.lastName as string, email: body.email as string, roles, ...rec })
  }
  if (action === 'enabled') {
    if (self && !body.enabled) throw apiError(400, { message: SELF })
    // As the BFF: whoever approves for a unit is asked about first. ?viec=3: with work still waiting.
    const units = state.units.filter((u) => u.approvers.some((a) => a.id === user.id)), openTasks = Number(params.get('viec') ?? 0)
    if (!body.enabled && !body.force && (units.length || openTasks)) throw apiError(409, { code: 'DANG_DUYET', message: 'Người này đang duyệt cho một đơn vị', units: units.map((u) => ({ id: u.ma, name: u.ten })), openTasks, openTasksMore: false })
    user.enabled = body.enabled as boolean
    return { ok: true }
  }
  if (action === 'password') {
    if (body.password !== undefined && (body.password as string).length < 8) throw apiError(400, { message: 'Mật khẩu cần ít nhất 8 ký tự, không trùng tên đăng nhập hay email' })
    user.hasPassword = true
    return body.password === undefined ? { ok: true, password: 'mau2-mau3-mau4' } : { ok: true }
  }
  throw new Error(`Chưa có dữ liệu giả cho ${method} ${route}`)
}
const userSub = user.sub

// As the BFF (spec 5.1, 5.2): only quan-tri-he-thong; a locked unit keeps its approvers; an account that is locked cannot approve;
// emptying a unit that has pending tasks (?pending=1) is a 409; more than 10 approvers is a 400.
const slug = (text: string, none = 'don-vi'): string => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || none
const WHY: Record<string, string> = { system: 'là vai trò hệ thống', unsupported: 'có mã không hỗ trợ' }
function unitsRoute(route: string, method: string, body: Record<string, unknown>): unknown {
  if (!F.USERS[who].realm_access.roles.includes('quan-tri-he-thong')) throw apiError(403, { message: F.NOT_SYSTEM_ADMIN })
  const word = state.config.terms?.donVi ?? 'đơn vị'
  if (method === 'GET') return { rows: state.units, fallback: F.FALLBACK_ROLE }
  const ten = String(body.ten ?? '').trim()
  if (!ten || ten.length > 100 || (body.approvers as string[] ?? []).length > 10) throw apiError(400, { message: 'Dữ liệu chưa hợp lệ' })
  const unit = method === 'PUT' ? state.units.find((u) => u.ma === route.split('/')[2]) : null
  if (method === 'PUT' && !unit) throw apiError(404, { message: `Không tìm thấy ${word}` })
  if (method === 'POST' && body.ma && (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(body.ma as string) || (body.ma as string).length > 40)) throw apiError(400, { message: 'Dữ liệu chưa hợp lệ' })
  if (method === 'POST' && state.units.some((u) => u.ma === body.ma)) throw apiError(409, { message: `Mã ${word} đã được dùng` })
  if (unit?.locked && body.approvers) {
    const shared = unit.locked === 'shared' ? `dùng chung với ${word} ${state.units.find((u) => u !== unit && u.role === unit.role)?.ten}` : WHY[unit.locked]
    throw apiError(400, { message: `Vai trò duyệt của ${word} này ${shared}; đổi vai trò của từng người ở trang Người và ${word}` })
  }
  const current = unit?.approvers.map((a) => a.id) ?? []
  // As the BFF: the approver checks run only when the list differs from the current holders.
  const changed = !unit || (body.approvers && JSON.stringify([...body.approvers as string[]].sort()) !== JSON.stringify([...current].sort()))
  const wanted: UnitApprover[] = !changed ? unit.approvers : (body.approvers as string[] ?? []).map((id) => {
    const u = state.users.find((x) => x.id === id)
    if (!u) throw apiError(404, { message: 'Không tìm thấy người dùng' })
    if (!u.enabled) throw apiError(400, { message: 'Tài khoản đã khóa không thể làm người duyệt' })
    return F.approver(id) ?? { id, username: u.username, name: `${u.lastName} ${u.firstName}`.trim(), enabled: true }
  })
  if (unit && body.approvers && !wanted.length && unit.role && params.has('pending')) {
    throw apiError(409, { message: `Còn 3 việc đang chờ người duyệt của ${word} này. Hãy chọn người duyệt mới, hoặc đợi xử lý xong rồi bỏ trống.` })
  }
  const row: UnitSummary = unit ?? { ma: body.ma as string || slug(ten), role: null, members: 0, locked: null, roleMissing: false } as unknown as UnitSummary
  if (!unit) {
    const base = row.ma
    for (let n = 2; state.units.some((u) => u.ma === row.ma); n++) row.ma = `${base}-${n}`
    state.units.push(row)
    // ?fail=create-approvers: the unit is inserted, then setting its approvers fails (a second save would make a duplicate).
    if (params.get('fail') === 'create-approvers' && wanted.length) {
      row.ten = ten
      row.approvers = []
      throw apiError(502, { message: `Đã tạo ${word} nhưng chưa lưu xong người duyệt, hãy chọn lại người duyệt` })
    }
  }
  row.ten = ten
  if (body.approvers || !unit) {
    row.approvers = wanted
    if (wanted.length && !row.role) row.role = `truong-${row.ma}`
    if (wanted.length) row.roleMissing = false
    for (const u of state.users) if (!row.locked && row.role) u.roles = [...u.roles.filter((r) => r !== row.role), ...wanted.some((a) => a.id === u.id) ? [row.role] : []]
    if (!wanted.length && !row.locked) row.role = null
  }
  return row
}

// As the BFF: a role of a unit is renamed on the units page; a missing role is a 404.
function roleAdminRoute(route: string, method: string, body: Record<string, unknown>): unknown {
  if (!F.USERS[who].realm_access.roles.includes('quan-tri-he-thong')) throw apiError(403, { message: F.NOT_SYSTEM_ADMIN })
  if (method === 'GET') return empty ? { rows: state.roleAdmin.rows.filter((r) => r.kind === 'system'), unlabeled: [] } : state.roleAdmin
  const ten = String(body.ten ?? '').trim()
  const phong_ban = String(body.phong_ban ?? '').trim()
  if (!ten || ten.length > 100 || phong_ban.length > 80) throw apiError(400, { message: 'Dữ liệu chưa hợp lệ' })
  const { rows, unlabeled } = state.roleAdmin
  const code = method === 'PUT' ? decodeURIComponent(route.split('/')[2]) : ''
  if (rows.some((r) => r.ma !== code && plain(`${r.ten}\n${r.phong_ban}`) === plain(`${ten}\n${phong_ban}`))) throw apiError(409, { message: `Đã có vai trò tên ${ten}${phong_ban ? ` trong nhóm ${phong_ban}` : ''}. Hãy đặt tên khác.` })
  if (method === 'POST') {
    const base = slug(ten, 'vai-tro')
    let ma = base
    for (let n = 2; rows.some((r) => r.ma === ma) || unlabeled.includes(ma); n++) ma = `${base}-${n}`
    const row = { ma, ten, phong_ban, holders: 0, steps: [], kind: 'custom' as const }
    rows.push(row)
    return row
  }
  const ma = code
  const row = rows.find((r) => r.ma === ma)
  if (!row && !unlabeled.includes(ma)) throw apiError(404, { message: 'Không tìm thấy vai trò' })
  if (row?.kind === 'unit') throw apiError(400, { message: 'Vai trò của đơn vị đổi tên cùng đơn vị đó, ở trang Người và đơn vị' })
  if (row) return Object.assign(row, { ten, phong_ban })
  unlabeled.splice(unlabeled.indexOf(ma), 1)
  const made = { ma, ten, phong_ban, holders: 0, steps: [], kind: 'custom' as const }
  rows.push(made)
  return made
}
const SELF = 'Không thể tự khóa hoặc tự gỡ quyền quản trị của mình'

// ?many=1: 400 tasks, to see paging with many pages.
if (params.has('mau')) state.tasks.push(...samples.map((s) => s.row))
if (params.has('many')) state.users.push(...Array.from({ length: 375 }, (_, i) => ({ ...state.users[1 + (i % 24)], id: `u-m${i}`, username: `nv.m${i}` })))
if (params.has('long')) { state.units[0].ten = 'Phòng Hành chính, Tổng hợp, Pháp chế và Quản lý cơ sở vật chất khu vực miền Trung Tây Nguyên'; Object.assign(state.users[2], { firstName: 'Nguyệt Ánh Dương', lastName: 'Tôn Nữ Công Huyền Hoàng Thị', email: 'ton-nu-cong-huyen-hoang-thi-nguyet-anh-duong@chinhanh-mientrung.example.vn' }) }
if (params.has('many')) state.tasks = Array.from({ length: 400 }, (_, i) => ({ ...state.tasks[i % state.tasks.length], id: `task-m${i}` }))

for (const d of state.documents) {
  const issuer = user.realm_access.roles.includes(d.issuer_group)
  Object.assign(d, { can_revoke: d.status !== 'da-thu-hoi' && issuer, can_reissue: d.status === 'da-thu-hoi' && issuer })
}

// The live screen's push: `chao`, then every 3 s one scripted event over the mock graph's own processes and steps, with a
// `: ping` comment between; it stops on cancel or abort. The first events come quickly so the page shows life at once.
export async function stream(path: string, { signal, body }: { signal?: AbortSignal; body?: unknown } = {}): Promise<ReadableStream<Uint8Array>> {
  if (path === '/tro-ly/suy-luan') return suyLuan(body as Record<string, unknown>, signal)
  if (path.startsWith('/thiet-bi/truc-tiep')) return otStream(signal)
  if (!path.startsWith('/ban-sao/truc-tiep')) throw apiError(404, { message: 'Không tìm thấy' })
  const { nodes } = F.banSaoKhung(who)
  const processes = nodes.filter((n) => n.kind === 'Process')
  const steps = nodes.filter((n) => n.kind === 'Step')
  const part = (key: string) => key.split(':').slice(1)
  const script: Record<string, unknown>[] = []
  for (const p of processes) {
    script.push({ loai: 'gui', quyTrinh: p.key.slice('Process:'.length) })
    for (const s of steps.filter((x) => x.key.startsWith(`Step:${part(p.key)[0]}:`))) {
      const [quyTrinh, buoc] = part(s.key)
      script.push({ loai: 'quyet-dinh', quyTrinh, buoc, ketQua: ['duyet', 'tu-choi', 'bo-sung'][script.length % 3] })
    }
    script.push({ loai: 'dong-bo', version: script.length })
  }
  if (!script.length) script.push({ loai: 'dong-bo', version: 1 })
  const enc = new TextEncoder()
  let timer: ReturnType<typeof setInterval> | undefined
  let first: ReturnType<typeof setTimeout> | undefined
  let i = 0
  const send = (c: ReadableStreamDefaultController<Uint8Array>, text: string) => { try { c.enqueue(enc.encode(text)) } catch { /* closed */ } }
  return new ReadableStream<Uint8Array>({
    start(c) {
      send(c, 'event: chao\ndata: {"version":1,"syncedAt":null}\n\n')
      const beat = () => {
        const e = script[i++ % script.length]
        send(c, `: ping\n\nevent: ${e.loai}\ndata: ${JSON.stringify({ ...e, at: new Date().toISOString() })}\n\n`)
      }
      first = setTimeout(beat, 800)
      timer = setInterval(beat, 3000)
      signal?.addEventListener('abort', () => { clearTimeout(first); clearInterval(timer); try { c.close() } catch { /* closed */ } }, { once: true })
    },
    cancel() { clearTimeout(first); clearInterval(timer) },
  })
}

// The device page's push: `chao`, then an 'ot' event every 5 s, as the simulator's readings would bring.
function otStream(signal: AbortSignal | undefined): ReadableStream<Uint8Array> {
  const enc = new TextEncoder()
  let timer: ReturnType<typeof setInterval> | undefined
  return new ReadableStream<Uint8Array>({
    start(c) {
      const send = (text: string) => { try { c.enqueue(enc.encode(text)) } catch { /* closed */ } }
      send('event: chao\ndata: {}\n\n')
      timer = setInterval(() => send(`event: ot\ndata: ${JSON.stringify({ loai: 'ot', at: new Date().toISOString() })}\n\n`), 5000)
      signal?.addEventListener('abort', () => { clearInterval(timer); try { c.close() } catch { /* closed */ } }, { once: true })
    },
    cancel() { clearInterval(timer) },
  })
}

// The assistant's live reading, one step every 450 ms, then the answer: what the server's own rules make of the question on the mock's data
// (what it can do, a prepared action), the drafted request for something to buy, else one answer about spending. ?troLyLoi=1 fails the first question.
// Imported when first asked: it brings the model clients along, which read process.env when they load.
async function rules() {
  (globalThis as { process?: unknown }).process ??= { env: {} }
  const { createHoiDap } = await import('../../server/ekg/hoi-dap.ts')
  const gw = async (_token: string, path: string, opts?: { body?: { p?: Record<string, unknown> } }) => (path.endsWith('ekg_hoi_nut') ? F.hoiNut(String(opts?.body?.p?.key))
    // The requests that pay a supplier: whoever approves reads those of others, a sender only their own.
    : path.endsWith('ekg_hoi_ho_so') && opts?.body?.p?.vendor ? { rows: [{ key: 'Request:pi:hd-001', label: 'In ấn tài liệu sự kiện cuối năm', props: { submitter: who === 'sv' ? user.preferred_username : 'nv.hcth' } }] }
    : path.endsWith('ekg_hoi_ngan_sach') ? F.hoiNganSach(who, opts?.body?.p)
    : path.endsWith('ekg_hoi_danh_muc')
    ? { units: F.BULLETIN_UNITS.map((u) => ({ code: u.ma_dv, name: u.ten, head: u.nhom_truong, member: u.ma_dv === 'hcth' && who !== 'sv' })), processes: F.processes.map((p) => ({ key: p.key, name: p.name })), categories: [], vendors: F.SUPPLIERS.map(({ key, label }) => ({ key, name: label })), years: [2026] }
    : path.endsWith('ekg_hoi_tong_hop') && opts?.body?.p?.by === 'unit' && who !== 'sv' ? { count: 4, amount: 7_000_000, groups: F.BULLETIN_UNITS.map((u, i) => ({ group: u.ma_dv, label: u.ten, count: 2, amount: [4_500_000, 2_500_000][i] })) }
    : path.endsWith('ekg_hoi_tong_hop') && who !== 'sv' ? { count: 9, amount: 212_000_000, groups: F.SUPPLIERS.map(({ key, label, count, amount }) => ({ group: key, label, count, amount })) }
      : { count: 0, amount: 0, groups: [], rows: [] })
  return createHoiDap({ gw: gw as never, chat: async () => { throw new Error('no model here') }, docLech: async () => F.LECH, duongTat: true })
}
let failing = params.has('troLyLoi')
async function suyLuan(body: Record<string, unknown>, signal: AbortSignal | undefined): Promise<ReadableStream<Uint8Array>> {
  // The mock's tasks have readable ids, which the server would refuse.
  const cau = String(body.cau), page = trangOf(body) ?? (body.trang === 'ho-so' ? { loai: 'ho-so' as const, id: String(body.id) } : null)
  const get = (path: string) => api(path.replace(/^\/api/, '')).catch(() => null)
  const post = (path: string, sent: unknown) => api(path.replace(/^\/api/, ''), { method: 'POST', body: sent })
  const plain = { citations: [], steps: [], search: null, trang: page }
  const one = (loai: string, nhan: string): [string, unknown][] => [['buoc', { ma: loai, loai, trangThai: 'dang', nhan }], ['buoc', { ma: loai, loai, trangThai: 'xong', nhan }]]
  const read = async (): Promise<[string, unknown][]> => {
    if (failing) { failing = false; return [...one('hieu', 'Đọc câu hỏi'), ['loi', { message: 'Trợ lý đang bận, thử lại sau ít phút.' }]] }
    const leader = user.realm_access.roles.includes('ban-giam-doc'), reviews = state.tasks.length > 0
    const kn = nhanKhaNang(cau, page)
    if (kn) return [...one('hieu', 'Xem khả năng hỗ trợ'), ['ket-qua', { ...plain, ...traLoiKhaNang(kn, { trang: page, quyen: { coGui: true, coDuyet: reviews, coNhac: leader, coGiaoTam: leader, coNganSach: F.hoiDapQuyen(who).nganSach } }) }]]
    const v = nhanViec(cau, page), cb = createChuanBi({ get, post })
    const h = v.viec === 'duyet-nhanh' ? await cb.duyetNhanh({ text: cau, tien: v.tien }) : v.viec === 'xep-viec' ? await cb.xepViec() : v.viec === 'nhac' ? await cb.nhac({ text: cau })
      : v.viec === 'soan-y-kien' && page?.loai === 'ho-so' ? await cb.soanYKien({ taskId: page.id, quyetDinh: v.quyetDinh, lyDo: v.lyDo }) : null
    if (h) return [...one('trang', 'Đọc trang đang mở'), ...one('lam-giup', 'Chuẩn bị việc'), ['ket-qua', { ...plain, ...(h.khongCo ? { answer: { text: h.khongCo, by: 'tro-ly' } }
      : { answer: { text: `${h.tieuDe}. Bạn xem lại rồi bấm xác nhận.`, by: 'tro-ly' }, hanhDong: { ...h, troLy: { viec: v.viec, cau } } }) }]]
    // What the server answers by rule, with no model: the server's own service over the mock's data.
    if (huongDan(cau) || laCauHoi(cau) || hoiNhaCungCap(cau) || /còn (bao nhiêu|lại)|con (bao nhieu|lai)|sắp hết|sap het/i.test(cau) || /vấn đề|van de|rủi ro|^nhà cung cấp/i.test(cau) || (tachCau(cau).length > 1 && !/\d/.test(cau)) || (!F.model.on && !/mua|thuê|laptop|mực|ngân sách|chi |bao nhiêu/i.test(cau))) {
      const out = await (await rules()).ask({ username: user.preferred_username, token: '', roles: user.realm_access.roles }, cau, { truoc: body.truoc as never, nguon: {
        deNghiCuaToi: async () => state.requests.map((r) => ({ id: r.process_instance_id, title: r.title, status: r.status, process: r.process })), guiDuoc: async () => F.processes.map((p) => p.name) } })
      return [...one('hieu', 'Đọc câu hỏi'), ['ket-qua', { ...out, trang: page }]]
    }
    if (/mua|thuê|laptop|mực/i.test(cau)) return [...F.suyLuanBuoc().map((e): [string, unknown] => ['buoc', e]), ['ket-qua', F.suyLuanKetQua()]]
    return [...one('hieu', 'Đọc câu hỏi'), ...one('ngan_sach', 'Ngân sách của Phòng Hành chính'), ...one('viet', 'Viết câu trả lời'), ['ket-qua', { ...F.hoiDapAnswer(), ...(!F.model.on && { answer: { ...F.hoiDapAnswer().answer, by: 'tra-thang' } }), trang: page }]]
  }
  const events = await read()
  const enc = new TextEncoder()
  let timer: ReturnType<typeof setTimeout> | undefined
  return new ReadableStream<Uint8Array>({
    start(c) {
      let i = 0
      const next = () => {
        if (i === events.length) { try { c.close() } catch { /* closed */ } return }
        const [event, data] = events[i++]!
        try { c.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)) } catch { return }
        timer = setTimeout(next, 450)
      }
      next()
      signal?.addEventListener('abort', () => { clearTimeout(timer); try { c.error(new DOMException('stopped', 'AbortError')) } catch { /* closed */ } }, { once: true })
    },
    cancel() { clearTimeout(timer) },
  })
}

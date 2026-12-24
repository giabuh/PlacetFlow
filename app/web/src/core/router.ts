// SPDX-License-Identifier: Apache-2.0
// Hash routes of the app: pure functions, no DOM and no Vue. App.vue turns location.hash into the ROUTE ref with
// parseRoute and screens navigate with routeOf; an unknown hash shows Trang chính (home).
export const ROUTES = {
  home: '',
  overview: 'tong-quan',
  catalog: 'quy-trinh',
  start: 'quy-trinh/:key',
  registers: 'so-du-lieu',
  registerNew: 'so-du-lieu/tao',
  register: 'so-du-lieu/:id',
  registerImport: 'so-du-lieu/:id/nhap',
  registerRow: 'so-du-lieu/:id/dong/:row',
  app: 'ung-dung/:key',
  appPage: 'ung-dung/:key/:page',
  appCase: 'ung-dung/:key/ho-so/:id',
  mine: 'de-nghi',
  track: 'de-nghi/:id',
  workbench: 'bang-cong-viec',
  tasks: 'viec',
  task: 'viec/:id',
  hangCho: 'hang-cho',
  docs: 'van-ban',
  operations: 'van-hanh',
  insights: 'vuong-mac',
  lienThong: 'lien-thong',
  napTep: 'lien-thong/tai-tep',
  xemDuLieu: 'lien-thong/tep/:slug',
  cauHinhDuLieu: 'lien-thong/cau-hinh',
  hoiDap: 'hoi-dap',
  baiHoc: 'bai-hoc',
  hopDen: 'hop-den',
  hopDenChiTiet: 'hop-den/:seq',
  theoNgay: 'theo-ngay',
  banSao: 'ban-sao',
  mucToChuc: 'ban-sao/:key',
  thietBi: 'thiet-bi',
  trinhDien: 'trinh-dien',
  xemTep: 'xem-tep',
  quyChe: 'quy-che',
  thayDoi: 'thay-doi',
  admin: 'quan-ly',
  canvas: 'khung-ve',
  canvasOpen: 'khung-ve/:key',
  settings: 'cai-dat',
  setup: 'thiet-lap',
  users: 'nguoi-dung',
  units: 'don-vi', // the page of the people too, which has the units beside them
  roles: 'vai-tro',
  system: 'he-thong',
  plugins: 'plugin',
  account: 'tai-khoan',
  ketNoiAI: 'ket-noi-ai',
  xacNhan: 'xac-nhan/:id',
  laySo: 'lay-so/:ma',
} as const

export type RouteName = keyof typeof ROUTES
export type RouteParams = Record<string, string>
export type RouteQuery = Record<string, string>
export type RouteParamValues = Record<string, string | number | null | undefined>
export type RouteQueryValues = Record<string, string | number | boolean | null | undefined>
export type ParsedRoute = { name: RouteName; params: RouteParams; query: RouteQuery }

// A description waiting for the canvas in localStorage; the address only names it (?mo-ta=<id>).
export const DESCRIBE_KEY = 'placetflow-mo-ta:'
// The canvas tab tells the pack screen in another tab how far that description has come: { id, state: 'drawn' | 'deployed', name, key }.
export const DRAW_CHANNEL = 'placetflow-goi-ve'

const FALLBACK: RouteName = 'home'
// Old addresses still open their page (the 6-step form's opens the canvas); links are only ever built from ROUTES.
const ALIASES = { canvas: 'thiet-ke', canvasOpen: 'thiet-ke/:key', account: 'passkey' } as const
const PATTERNS = [...Object.entries(ROUTES), ...Object.entries(ALIASES)].map(([name, path]) => ({ name, parts: path.split('/') })) as { name: RouteName; parts: string[] }[]

const decode = (part: string): string | null => {
  try {
    return decodeURIComponent(part)
  } catch {
    return null
  }
}

function match(segments: string[]): { name: RouteName; params: RouteParams } | null {
  for (const { name, parts } of PATTERNS) {
    if (parts.length !== segments.length) continue
    const params: RouteParams = {}
    let ok = true
    parts.forEach((part, i) => {
      if (!ok) return
      if (!part.startsWith(':')) {
        ok = part === segments[i]
        return
      }
      const value = decode(segments[i])
      if (!value) ok = false
      else params[part.slice(1)] = value
    })
    if (ok) return { name, params }
  }
  return null
}

// The hash without '#', and its path without the slashes around it.
function split(hash: string | null | undefined): { text: string; cut: number; path: string } {
  const text = String(hash ?? '').replace(/^#/, '')
  const cut = text.indexOf('?')
  return { text, cut, path: (cut < 0 ? text : text.slice(0, cut)).replace(/^\/+/, '').replace(/\/+$/, '') }
}

// Whether a hash names a page of the app. No hash at all ('' or '#') counts as known: it is the overview's own address.
// App.vue replaces an unknown one with the overview's, so the address bar never keeps a link that leads nowhere.
export function knownRoute(hash: string | null | undefined): boolean {
  const { path } = split(hash)
  return !path || match(path.split('/')) !== null
}

// '#/viec/abc%2F1?ai=hop-le' → { name: 'task', params: { id: 'abc/1' }, query: { ai: 'hop-le' } }
export function parseRoute(hash: string | null | undefined): ParsedRoute {
  const { text, cut, path } = split(hash)
  const found = match(path.split('/'))
  if (!found) return { name: FALLBACK, params: {}, query: {} }
  const search = cut < 0 ? '' : text.slice(cut + 1)
  const query = Object.fromEntries(new URLSearchParams(search))
  // Where the template hub sends people since before the page stood alone.
  if (found.name === 'settings' && query.tab === 'pack') return { name: 'setup', params: {}, query: {} }
  return { name: found.name, params: found.params, query }
}

// The inverse of parseRoute; query entries that are empty, null or undefined are left out.
export function routeOf(name: string, params: RouteParamValues = {}, query: RouteQueryValues = {}): string {
  if (!Object.hasOwn(ROUTES, name)) throw new Error(`Unknown route: ${name}`)
  const path = ROUTES[name as RouteName]
    .split('/')
    .map((part) => {
      if (!part.startsWith(':')) return part
      const key = part.slice(1)
      const value = params[key]
      if (value === undefined || value === null || value === '') throw new Error(`Route ${name} needs the param ${key}`)
      return encodeURIComponent(value)
    })
    .join('/')
  const search = new URLSearchParams(Object.entries(query).filter(([, value]) => value !== undefined && value !== null && value !== '') as [string, string][]).toString()
  return `#/${path}${search ? `?${search}` : ''}`
}

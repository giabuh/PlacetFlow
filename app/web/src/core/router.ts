// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Hash routes of the app: pure functions, no DOM and no Vue. App.vue turns location.hash into the ROUTE ref with
// parseRoute and screens navigate with routeOf; an unknown hash shows the app portal (home).
export const ROUTES = {
  home: '',
  overview: 'tong-quan',
  catalog: 'quy-trinh',
  start: 'quy-trinh/:key',
  mine: 'de-nghi',
  track: 'de-nghi/:id',
  tasks: 'viec',
  task: 'viec/:id',
  docs: 'van-ban',
  operations: 'van-hanh',
  insights: 'vuong-mac',
  lienThong: 'lien-thong',
  hoiDap: 'hoi-dap',
  baiHoc: 'bai-hoc',
  hopDen: 'hop-den',
  hopDenChiTiet: 'hop-den/:seq',
  theoNgay: 'theo-ngay',
  banSao: 'ban-sao',
  trinhDien: 'trinh-dien',
  xemTep: 'xem-tep',
  quyChe: 'quy-che',
  thayDoi: 'thay-doi',
  admin: 'quan-ly',
  canvas: 'khung-ve',
  canvasOpen: 'khung-ve/:key',
  settings: 'cai-dat',
  users: 'nguoi-dung',
  units: 'don-vi',
  roles: 'vai-tro',
  system: 'he-thong',
  plugins: 'plugin',
  passkey: 'passkey',
  ketNoiAI: 'ket-noi-ai',
  xacNhan: 'xac-nhan/:id',
}

// A description waiting for the canvas in localStorage; the address only names it (?mo-ta=<id>).
export const DESCRIBE_KEY = 'placetflow-mo-ta:'
// The canvas tab tells the pack screen in another tab how far that description has come: { id, state: 'drawn' | 'deployed', name, key }.
export const DRAW_CHANNEL = 'placetflow-goi-ve'

const FALLBACK = 'home'
// The old address of the 6-step form still opens the canvas; links are only ever built from ROUTES.
const ALIASES = { canvas: 'thiet-ke', canvasOpen: 'thiet-ke/:key' }
const PATTERNS = [...Object.entries(ROUTES), ...Object.entries(ALIASES)].map(([name, path]) => ({ name, parts: path.split('/') }))

const decode = (part) => {
  try {
    return decodeURIComponent(part)
  } catch {
    return null
  }
}

function match(segments) {
  for (const { name, parts } of PATTERNS) {
    if (parts.length !== segments.length) continue
    const params = {}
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
function split(hash) {
  const text = String(hash ?? '').replace(/^#/, '')
  const cut = text.indexOf('?')
  return { text, cut, path: (cut < 0 ? text : text.slice(0, cut)).replace(/^\/+/, '').replace(/\/+$/, '') }
}

// Whether a hash names a page of the app. No hash at all ('' or '#') counts as known: it is the overview's own address.
// App.vue replaces an unknown one with the overview's, so the address bar never keeps a link that leads nowhere.
export function knownRoute(hash) {
  const { path } = split(hash)
  return !path || match(path.split('/')) !== null
}

// '#/viec/abc%2F1?ai=hop-le' → { name: 'task', params: { id: 'abc/1' }, query: { ai: 'hop-le' } }
export function parseRoute(hash) {
  const { text, cut, path } = split(hash)
  const found = match(path.split('/'))
  if (!found) return { name: FALLBACK, params: {}, query: {} }
  const search = cut < 0 ? '' : text.slice(cut + 1)
  return { name: found.name, params: found.params, query: Object.fromEntries(new URLSearchParams(search)) }
}

// The inverse of parseRoute; query entries that are empty, null or undefined are left out.
export function routeOf(name, params = {}, query = {}) {
  if (!Object.hasOwn(ROUTES, name)) throw new Error(`Unknown route: ${name}`)
  const path = ROUTES[name]
    .split('/')
    .map((part) => {
      if (!part.startsWith(':')) return part
      const key = part.slice(1)
      const value = params[key]
      if (value === undefined || value === null || value === '') throw new Error(`Route ${name} needs the param ${key}`)
      return encodeURIComponent(value)
    })
    .join('/')
  const search = new URLSearchParams(Object.entries(query).filter(([, value]) => value !== undefined && value !== null && value !== '')).toString()
  return `#/${path}${search ? `?${search}` : ''}`
}

// SPDX-License-Identifier: Apache-2.0
// Hash routes of the app: pure functions, no DOM and no Vue. App.vue turns location.hash into the ROUTE ref with
// parseRoute and screens navigate with routeOf; an unknown hash shows the overview.
export const ROUTES = {
  overview: 'tong-quan',
  catalog: 'quy-trinh',
  start: 'quy-trinh/:key',
  mine: 'de-nghi',
  track: 'de-nghi/:id',
  tasks: 'viec',
  task: 'viec/:id',
  docs: 'van-ban',
  insights: 'vuong-mac',
  admin: 'quan-ly',
}

const FALLBACK = 'overview'
const PATTERNS = Object.entries(ROUTES).map(([name, path]) => ({ name, parts: path.split('/') }))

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

// '#/viec/abc%2F1?ai=hop-le' → { name: 'task', params: { id: 'abc/1' }, query: { ai: 'hop-le' } }
export function parseRoute(hash) {
  const text = String(hash ?? '').replace(/^#/, '')
  const cut = text.indexOf('?')
  const path = (cut < 0 ? text : text.slice(0, cut)).replace(/^\/+/, '').replace(/\/+$/, '')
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

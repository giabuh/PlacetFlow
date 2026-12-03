// SPDX-License-Identifier: Apache-2.0
// The address of the visitor's own PlacetFlow, kept in this browser only.
export const BASE_KEY = 'placetflow-hub:base'

const PRIVATE_HOST = /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[^.]+(\.[^.]+)*\.local)$/

// Returns origin + path without trailing slash, or null when the text is not a usable address.
export function validBase(text: unknown): string | null {
  let u: URL
  try { u = new URL(String(text ?? '').trim()) } catch { return null }
  if (u.username || u.password || !u.hostname) return null
  if (u.protocol === 'http:' ? !PRIVATE_HOST.test(u.hostname) : u.protocol !== 'https:') return null
  return u.origin + u.pathname.replace(/\/+$/, '')
}

export const pluginLink = (base: string, id: string): string => `${base}/#/plugin?tab=catalog&plugin=${encodeURIComponent(id)}`
export const packLink = (base: string): string => `${base}/#/cai-dat`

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

// Addresses inside PlacetFlow, after the visitor's own base.
export const pluginPath = (id: string): string => `/#/plugin?tab=catalog&plugin=${encodeURIComponent(id)}`
export const PACK_PATH = '/#/cai-dat?tab=pack'
export const CANVAS_PATH = '/#/khung-ve'
export const REGISTERS_PATH = '/#/so-du-lieu'

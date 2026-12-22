// SPDX-License-Identifier: Apache-2.0
import { isLabel } from './manifest.ts'

export type GuestForm = { heading: string; courses: string[] }
export type GuestPage = GuestForm & { id: string; mode?: AccessMode; expires?: string | null; recipient?: string | null; used?: string | null }
export type Interest = { id: string; name: string; phone: string; course: string; received: string }
export const validId = (id: unknown): id is string => typeof id === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)
export const guestForm = (value: unknown): GuestForm | null => {
  if (!value || typeof value !== 'object' || Object.keys(value).sort().join() !== 'courses,heading') return null
  const { heading, courses } = value as GuestForm
  if (!isLabel(heading) || !Array.isArray(courses) || !courses.length || courses.length > 10 || !courses.every(isLabel)) return null
  const names = courses.map(s => s.trim())
  if (new Set(names.map(s => s.toLowerCase())).size !== names.length) return null
  return { heading: heading.trim(), courses: names }
}
export function guestInput(value: unknown) {
  if (!value || typeof value !== 'object' || Object.keys(value).sort().join() !== 'course,name,phone,request') return null
  const { name, phone, request, course } = value as Record<string,unknown>
  const number = typeof phone === 'string' ? phone.replace(/[ .-]/g,'') : ''
  if (!validId(request) || !isLabel(course) || !validGuestName(name) || !/^\+?[0-9]{8,15}$/.test(number)) return null
  return { name: name.trim(), phone: number, request, course }
}
export function validGuestName(name: unknown): name is string {
  return typeof name === 'string' && name.length <= 120 && /^[\p{L}\p{M} .’'-]+$/u.test(name) && /\p{L}/u.test(name)
}

export const accessModes = {
  public: 'Ai có địa chỉ trang',
  link: 'Liên kết riêng',
  password: 'Mật khẩu',
  otp: 'Mã dùng một lần',
  customer: 'Tài khoản khách hàng',
} as const
export type AccessMode = keyof typeof accessModes
export type ShareOptions = { mode: AccessMode; minutes: number | null; recipient?: string; password?: string }
export type GuestResult = { active: number; page: GuestPage | null; preset?: GuestForm; secret?: string }
export function shareOptions(value: unknown): ShareOptions | null {
  if (value === undefined) return { mode: 'public', minutes: null }
  if (!value || typeof value !== 'object') return null
  const { mode, minutes, recipient, password } = value as ShareOptions
  if (!Object.hasOwn(accessModes,mode) || typeof mode !== 'string') return null
  if (minutes !== null || mode !== 'public') {
    if (typeof minutes !== 'number' || !Number.isSafeInteger(minutes) || minutes < 1 || minutes > (mode === 'otp' ? 10 : 43200)) return null
  }
  if (mode === 'customer') return validId(recipient) ? { mode, minutes, recipient: recipient.toLowerCase() } : null
  if (mode === 'password') return typeof password === 'string' && password.trim().length >= 12 && password.length <= 128
    ? { mode, minutes, password } : null
  return { mode, minutes }
}

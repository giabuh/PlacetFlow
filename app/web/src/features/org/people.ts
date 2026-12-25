// SPDX-License-Identifier: Apache-2.0
// Pure helpers of the people pages: a login from a name, what is wrong with a form, and what the administering roles open.
import type { UserListRow } from '../../../../server/org/types.ts'
import { plain } from '../../ui/table.ts'

export type PersonForm = { username: string; lastName: string; firstName: string; email: string; unit: string; title: string; roles: string[] }
export type FormErrors<K extends string = string> = Partial<Record<K, string>>

export const nameOf = (u: { lastName?: string; firstName?: string; username: string }): string => `${u.lastName ?? ''} ${u.firstName ?? ''}`.trim() || u.username

// "Nguyễn Văn" "An" → nguyen.van.an
export const loginOf = (lastName: string, firstName: string): string =>
  plain(`${lastName} ${firstName}`).split(/[^a-z0-9]+/).filter(Boolean).join('.').slice(0, 60).replace(/\.$/, '')

export function personErrors(f: PersonForm, adding: boolean): FormErrors<keyof PersonForm> {
  const out: FormErrors<keyof PersonForm> = {}
  if (!f.lastName.trim()) out.lastName = 'Nhập họ và tên đệm.'
  if (!f.firstName.trim()) out.firstName = 'Nhập tên.'
  // The server's own rule (server/org/users.ts).
  if (adding && !/^(?!service-account-)[a-z0-9._-]{3,60}$/.test(f.username.trim())) out.username = 'Từ 3 đến 60 ký tự, chỉ gồm chữ thường không dấu, số và các dấu . _ -'
  if (!f.email.trim()) out.email = 'Nhập email.'
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) out.email = 'Email chưa đúng, ví dụ an@congty.vn.'
  if (f.unit && !f.title.trim()) out.title = 'Nhập chức vụ.'
  return out
}

// Kept apart from the other roles: one slip here hands over the system. `opens` is read before it is given.
export const ADMIN_RIGHTS: { ma: string; opens: string }[] = [
  { ma: 'quan-tri-he-thong', opens: 'Thêm và khóa tài khoản, giao mọi vai trò, đổi tên và cách gọi của tổ chức, cài tiện ích, xem trạng thái hệ thống.' },
  { ma: 'quan-tri-quy-trinh', opens: 'Tạo, sửa và đưa quy trình vào sử dụng, tạo sổ dữ liệu, đọc nhật ký quyết định.' },
]
// The account that may do everything: said, never offered. Who installs the system gives it, outside this page.
export const FULL_ROLE = 'admin'
export const FULL = { name: 'Toàn quyền', opens: 'Có mọi vai trò trong hệ thống, kể cả duyệt thay các đơn vị. Chỉ người cài hệ thống đổi được quyền này.' }
export const isAdminRight = (ma: string): boolean => ADMIN_RIGHTS.some((r) => r.ma === ma)

// What everybody holds says the least, so it stands last.
export const rolesInOrder = (row: Pick<UserListRow, 'roles'>): string[] => [...row.roles].sort((a, b) => Number(a === 'nhan-vien') - Number(b === 'nhan-vien') || Number(isAdminRight(b)) - Number(isAdminRight(a)))

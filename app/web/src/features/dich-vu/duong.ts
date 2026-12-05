// SPDX-License-Identifier: Apache-2.0
// Which citizen screen a path is. The BFF (dich-vu/routes.ts) and the dev server send the same HTML for these paths.
export type Trang = { ten: 'danh-sach' } | { ten: 'lay-so'; ma: string } | { ten: 'phieu'; maXem: string } | { ten: 'khong-co' }

const MA = /^[a-z0-9-]{1,40}$/
const MA_XEM = /^[A-Za-z0-9_-]{16,64}$/

export function trangOf(pathname: string): Trang {
  const p = pathname.split('/').filter(Boolean)
  if (p[0] === 'dich-vu' && p.length === 1) return { ten: 'danh-sach' }
  if (p[0] === 'dich-vu' && p.length === 2 && MA.test(p[1])) return { ten: 'lay-so', ma: p[1] }
  if (p[0] === 'phieu' && p.length === 2 && MA_XEM.test(p[1])) return { ten: 'phieu', maXem: p[1] }
  return { ten: 'khong-co' }
}

export const DUONG_DANH_SACH = '/dich-vu'
export const duongLaySo = (ma: string): string => `/dich-vu/${encodeURIComponent(ma)}`
export const duongPhieu = (maXem: string): string => `/phieu/${encodeURIComponent(maXem)}`

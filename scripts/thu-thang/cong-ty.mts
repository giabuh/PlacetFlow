#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// The fictional company "Công ty TNHH Thương mại An Phát": 6 units, 60 invented people (fixed name lists, no real persons).
// Writes nhan-vien.csv (columns of `import-csv.sh ns_can_bo`), don-vi.csv (`ns_don_vi`) and cong-ty.json for the other scripts.
// Usage: node cong-ty.mts --seed 2411 --out <dir>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mulberry32, pick, flags } from './lib.mts'

export type Unit = { ma_dv: string; ten: string; nhom_truong: string }
export type Role = 'giam-doc' | 'truong-phong' | 'ke-toan' | 'nhan-su' | 'thu-kho' | 'it' | 'nhan-vien'
export type Person = { username: string; hoTen: string; unit: string; role: Role; roles: string[]; chucVu: string; manager: string | null }
export type Company = { ten: string; seed: number; units: Unit[]; people: Person[] }
type LayoutCounts = { gd?: number; tp?: number; kt?: number; ns?: number; tk?: number; it?: number; nv?: number }

export const CONG_TY = 'Công ty TNHH Thương mại An Phát'
export const UNITS: Unit[] = [
  { ma_dv: 'ban-giam-doc', ten: 'Ban Giám đốc', nhom_truong: '' },
  { ma_dv: 'kinh-doanh', ten: 'Phòng Kinh doanh', nhom_truong: 'tp-kinh-doanh' },
  { ma_dv: 'ke-toan', ten: 'Phòng Kế toán', nhom_truong: 'tp-ke-toan' },
  { ma_dv: 'nhan-su', ten: 'Phòng Nhân sự', nhom_truong: 'tp-nhan-su' },
  { ma_dv: 'mua-hang', ten: 'Phòng Mua hàng', nhom_truong: 'tp-mua-hang' },
  { ma_dv: 'kho-van', ten: 'Kho vận', nhom_truong: 'tp-kho-van' },
]
// Per unit: the extra specialists on top of its head, and how many plain staff. Totals: 1+6+3+2+2+1+45 = 60.
// The sixth "trưởng phòng" heads the director's office (Văn phòng), inside Ban Giám đốc.
const LAYOUT: Record<string, LayoutCounts> = {
  'ban-giam-doc': { gd: 1, tp: 1, it: 1, nv: 2 }, 'kinh-doanh': { tp: 1, nv: 17 }, 'ke-toan': { tp: 1, kt: 3, nv: 4 },
  'nhan-su': { tp: 1, ns: 2, nv: 2 }, 'mua-hang': { tp: 1, nv: 10 }, 'kho-van': { tp: 1, tk: 2, nv: 10 },
}
const ROLE_LABEL: Record<Role, string> = { 'giam-doc': 'Giám đốc', 'truong-phong': 'Trưởng phòng', 'ke-toan': 'Kế toán viên', 'nhan-su': 'Chuyên viên nhân sự',
  'thu-kho': 'Thủ kho', it: 'Quản trị hệ thống', 'nhan-vien': 'Nhân viên' }
const PREFIX: Record<Role, string> = { 'giam-doc': 'gd', 'truong-phong': 'tp', 'ke-toan': 'kt', 'nhan-su': 'ns', 'thu-kho': 'kho', it: 'it', 'nhan-vien': 'nv' }
const HO = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý']
const DEM_NAM = ['Văn', 'Hữu', 'Quốc', 'Minh', 'Đức', 'Thành', 'Gia', 'Ngọc']
const DEM_NU = ['Thị', 'Ngọc', 'Thùy', 'Thu', 'Mai', 'Kim', 'Bích', 'Hồng']
const TEN_NAM = ['Anh', 'Bình', 'Cường', 'Dũng', 'Giang', 'Hải', 'Hiếu', 'Hùng', 'Khánh', 'Long', 'Minh', 'Nam', 'Phúc', 'Quân', 'Sơn', 'Thắng', 'Tuấn', 'Việt']
const TEN_NU = ['An', 'Chi', 'Dung', 'Hà', 'Hạnh', 'Hoa', 'Hương', 'Lan', 'Linh', 'Mai', 'Ngân', 'Nhung', 'Phương', 'Thảo', 'Trang', 'Uyên', 'Vân', 'Yến']

// "Nguyễn Đức Hải" -> "nguyen.duc.hai" ASCII; đ is not decomposed by NFD.
export const ascii = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
const slug = (s: string): string => ascii(s).toLowerCase().replace(/[^a-z0-9]+/g, '')

// Same seed, same company. A person: { username, hoTen, unit, role, roles (Keycloak realm roles), manager, chucVu }.
export function buildCompany(seed: number | string | boolean): Company {
  const rng = mulberry32(Number(seed) * 7919 + 1)
  const usedNames = new Set<string>(), usedUsers = new Set<string>()
  const newName = (): string => {
    for (;;) {
      const nu = rng() < 0.5
      const name = `${pick(rng, HO)} ${pick(rng, nu ? DEM_NU : DEM_NAM)} ${pick(rng, nu ? TEN_NU : TEN_NAM)}`
      if (!usedNames.has(name)) { usedNames.add(name); return name }
    }
  }
  const username = (prefix: string, hoTen: string): string => {
    const parts = hoTen.split(' ')
    const base = `${prefix}.${slug(parts.at(-1)!)}${slug(parts[0])[0]}`
    let u = base
    for (let n = 2; usedUsers.has(u); n++) u = `${base}${n}`
    usedUsers.add(u)
    return u
  }
  const people: Person[] = []
  const add = (unit: Unit, role: Role, roles: string[], extra: { chucVu?: string } = {}): void => {
    const hoTen = newName()
    const u = role === 'truong-phong' ? `tp.${unit.ma_dv === 'ban-giam-doc' ? 'vp' : unit.ma_dv.replace(/-/g, '')}` : username(PREFIX[role], hoTen)
    usedUsers.add(u)
    people.push({ username: u, hoTen, unit: unit.ma_dv, role, roles, chucVu: extra.chucVu ?? ROLE_LABEL[role], manager: null })
  }
  for (const unit of UNITS) {
    const l = LAYOUT[unit.ma_dv]
    for (let i = 0; i < (l.gd ?? 0); i++) add(unit, 'giam-doc', ['ban-giam-doc'])
    for (let i = 0; i < (l.tp ?? 0); i++) {
      add(unit, 'truong-phong', [unit.nhom_truong || 'tp-van-phong'], { chucVu: unit.ma_dv === 'ban-giam-doc' ? 'Trưởng văn phòng' : `Trưởng ${unit.ten.toLowerCase()}` })
    }
    for (let i = 0; i < (l.kt ?? 0); i++) add(unit, 'ke-toan', ['ke-toan'])
    for (let i = 0; i < (l.ns ?? 0); i++) add(unit, 'nhan-su', ['nhan-su'])
    for (let i = 0; i < (l.tk ?? 0); i++) add(unit, 'thu-kho', ['thu-kho'])
    for (let i = 0; i < (l.it ?? 0); i++) add(unit, 'it', ['quan-tri-he-thong', 'quan-tri-quy-trinh'])
    for (let i = 0; i < (l.nv ?? 0); i++) add(unit, 'nhan-vien', ['nhan-vien'])
  }
  const director = people.find((p) => p.role === 'giam-doc')!.username
  const head = (unit: string): string => people.find((p) => p.unit === unit && p.role === 'truong-phong')!.username
  for (const p of people) {
    p.manager = p.role === 'giam-doc' ? null : p.role === 'truong-phong' ? director : head(p.unit)
  }
  return { ten: CONG_TY, seed: Number(seed), units: UNITS, people }
}

const csvCell = (v: string): string => (/[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v))
const csv = (header: string[], rows: string[][]): string => [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n') + '\n'
// Columns exactly as scripts/import-csv.sh ns_can_bo / ns_don_vi take them (docs/guides/DEPLOY_FOR_ORGANIZATION.md, bước 6).
export const CAN_BO_COLUMNS = ['ma_cb', 'ho_ten', 'don_vi', 'bo_mon', 'chuc_vu']
export const DON_VI_COLUMNS = ['ma_dv', 'ten', 'nhom_truong']
export const nhanVienCsv = (c: Company): string => csv(CAN_BO_COLUMNS, c.people.map((p) => [p.username, p.hoTen, p.unit, '', p.chucVu]))
export const donViCsv = (c: Company): string => csv(DON_VI_COLUMNS, c.units.map((u) => [u.ma_dv, u.ten, u.nhom_truong]))

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const f = flags(process.argv.slice(2))
  const out = typeof f.out === 'string' ? f.out : null
  if (!out) { console.error('Dùng: node cong-ty.mts --seed 2411 --out <thư mục>'); process.exit(1) }
  const company = buildCompany(f.seed ?? 2411)
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'nhan-vien.csv'), nhanVienCsv(company))
  writeFileSync(join(out, 'don-vi.csv'), donViCsv(company))
  writeFileSync(join(out, 'cong-ty.json'), JSON.stringify(company, null, 2) + '\n')
  console.log(`${company.ten}: ${company.units.length} đơn vị, ${company.people.length} người -> ${out}`)
}

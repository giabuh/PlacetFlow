// SPDX-License-Identifier: Apache-2.0
// Reads the files of a domain pack (gói ngành) without touching anything: the same files scripts/cai-goi.sh installs.
//   goi.json       {"orgName", "terms", "printNationalHeader"}          optional
//   don-vi.csv     ma_dv,ten,truong
//   nhan-vien.csv  ma,ho_ten,don_vi,chuc_vu[,vai_tro][,email]           vai_tro: roles separated by spaces
//   goi.json "vaiTro": [{ ma, ten }]   the pack's own groups (counters, rooms, a kiosk account)   optional
//   dinh-muc.csv   don_vi,han_muc,nguong_truong_phong                   optional, for the current year
//   mo-ta.txt      the organization in its own words, for the AI        optional
//   nguon-*.csv    a department's data (Liên thông mức 1), each declared in goi.json "nguon": [{ tep, ten, don_vi }]   optional
//   <key>.bpmn20.xml, <key>.*.dmn                                       optional
// shortcut: CSV only, because reading .xlsx needs a dependency; add one if customers cannot export CSV.
import { parseCsv } from '../ekg/nguon-ngoai.ts'
import { splitClauses } from '../ekg/quy-che.ts'
import { PLUGIN_ID, SEMVER } from '../plugins/manifest.ts'
import { isProtected, slug } from '../org/model.ts'
import type { TermKey } from '../org/types.ts'
import type {
  CsvRow,
  PackBudget,
  PackFile,
  PackOrg,
  PackPerson,
  PackPlugin,
  PackRole,
  PackSource,
  PackTruyenThong,
  PackUnit,
  ParsedPack,
} from './types.ts'

const UNIT_CODE = /^[a-z0-9]+(-[a-z0-9]+)*$/
const USERNAME = /^(?!service-account-)[a-z0-9._-]{3,60}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const BASE_ROLE = 'nhan-vien'
// One install runs inside one request through the gateway; about this many people fit in its time limit.
// shortcut: refuses larger files, make the install a background job when a customer has more staff.
const MAX_PEOPLE = 200
const MAX_UNITS = 100
const DESCRIPTION_MAX = 4000
const MAX_SOURCES = 20
const MAX_PLUGINS = 20
const MAX_ROLES = 50

// Excel writes ';' on Vietnamese systems and quotes a field holding the separator.
export function splitLine(line: string, sep: string): string[] {
  const out: string[] = []
  let cur = '', quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++ } else if (c === '"') quoted = false
      else cur += c
    } else if (c === '"' && !cur) quoted = true
    else if (c === sep) { out.push(cur); cur = '' } else cur += c
  }
  out.push(cur)
  return out.map((v) => v.trim())
}

// Rows as { line, <column>: value }; a problem is a sentence for the person who made the file.
export function readCsv<K extends string = string>(name: string, text: string, required: readonly string[], problems: string[]): Array<CsvRow<K>> {
  if (text.includes('�')) {
    problems.push(`${name}: tệp không phải UTF-8. Trong Excel hãy lưu bằng "CSV UTF-8 (Comma delimited)"`)
    return []
  }
  const lines = text.replace(/^﻿/, '').split(/\r\n|\r|\n/)
  const first = lines.findIndex((l) => l.trim())
  if (first < 0) { problems.push(`${name}: tệp rỗng`); return [] }
  const sep = lines[first].split(';').length > lines[first].split(',').length ? ';' : ','
  const header = splitLine(lines[first], sep).map((h) => h.toLowerCase())
  const missing = required.filter((c) => !header.includes(c))
  if (missing.length) { problems.push(`${name}: thiếu cột ${missing.join(', ')}`); return [] }
  const rows: Array<CsvRow<K>> = []
  lines.forEach((l, i) => {
    if (i <= first || !l.replace(/[;,]/g, '').trim()) return
    const cells = splitLine(l, sep)
    rows.push({ line: i + 1, ...Object.fromEntries(header.map((h, c) => [h, cells[c] ?? ''])) } as CsvRow<K>)
  })
  return rows
}

function repeated<T>(values: T[]): T[] {
  const seen = new Set<T>(), twice = new Set<T>()
  for (const v of values) (seen.has(v) ? twice : seen).add(v)
  return [...twice]
}

function readSettings(content: string, problems: string[]): PackOrg | null {
  let goi: Record<string, unknown>
  try { goi = JSON.parse(content.replace(/^﻿/, '')) } catch { problems.push('goi.json: không đọc được JSON'); return null }
  if (typeof goi?.orgName !== 'string' || !goi.orgName.trim() || goi.orgName.length > 100) { problems.push('goi.json: orgName phải có, tối đa 100 ký tự'); return null }
  if (goi.terms !== undefined && (typeof goi.terms !== 'object' || Array.isArray(goi.terms))) { problems.push('goi.json: terms phải là một bảng từ ngữ'); return null }
  return { orgName: goi.orgName.trim(), terms: goi.terms as Partial<Record<TermKey, string>> ?? {}, printNationalHeader: goi.printNationalHeader !== false }
}

// goi.json "plugins": [{ id, minVersion }], the plugins the pack needs; any other shape is a problem, not a crash.
function readPlugins(byName: Map<string, string>, problems: string[]): PackPlugin[] {
  let declared: unknown
  try { declared = JSON.parse((byName.get('goi.json') ?? '{}').replace(/^\uFEFF/, '')).plugins } catch { return [] }
  if (declared === undefined) return []
  if (!Array.isArray(declared) || declared.length > MAX_PLUGINS) { problems.push(`goi.json: plugins phải là danh sách tối đa ${MAX_PLUGINS} plugin`); return [] }
  const plugins: PackPlugin[] = []
  declared.forEach((d: Record<string, unknown> | null | undefined, i) => {
    const at = `goi.json plugin ${i + 1}`
    const ok = d && typeof d === 'object' && !Array.isArray(d) && Object.keys(d).every((k) => k === 'id' || k === 'minVersion')
    if (!ok) return problems.push(`${at}: chỉ gồm id và minVersion`)
    if (!(typeof d.id === 'string' && d.id.length <= 29 && PLUGIN_ID.test(d.id))) return problems.push(`${at}: id chỉ gồm chữ thường, số và dấu gạch ngang, tối đa 29 ký tự`)
    if (!(typeof d.minVersion === 'string' && SEMVER.test(d.minVersion))) return problems.push(`${at}: minVersion phải theo SemVer, ví dụ 1.0.0`)
    plugins.push({ id: d.id, minVersion: d.minVersion })
  })
  return plugins
}

// goi.json "vaiTro": [{ ma, ten }], the groups the pack's processes send work to (counters, rooms, the kiosk account).
// The code is the name without accents: that is the code the role screen (POST /api/role-admin) gives a role of that name,
// and the processes of the pack name the code.
function readRoles(byName: Map<string, string>, problems: string[]): PackRole[] {
  let declared: unknown
  try { declared = JSON.parse((byName.get('goi.json') ?? '{}').replace(/^\uFEFF/, '')).vaiTro } catch { return [] }
  if (declared === undefined) return []
  if (!Array.isArray(declared) || declared.length > MAX_ROLES) { problems.push(`goi.json: vaiTro phải là danh sách tối đa ${MAX_ROLES} vai trò`); return [] }
  const roles: PackRole[] = []
  declared.forEach((d: Record<string, unknown> | null | undefined, i) => {
    const at = `goi.json vai trò ${i + 1}`
    const ok = d && typeof d === 'object' && !Array.isArray(d) && Object.keys(d).every((k) => k === 'ma' || k === 'ten')
    if (!ok) return problems.push(`${at}: chỉ gồm ma và ten`)
    if (!(typeof d.ten === 'string' && d.ten.trim() && d.ten.length <= 100 && !/[\x00-\x1f\x7f]/.test(d.ten))) return problems.push(`${at}: ten phải có, tối đa 100 ký tự`)
    const code = slug(d.ten.trim(), 'vai-tro')
    if (isProtected(code)) return problems.push(`${at}: "${code}" là vai trò của hệ thống, hãy đặt tên khác`)
    if (d.ma !== code) return problems.push(`${at}: ma phải là "${code}" (tên viết không dấu, nối bằng dấu gạch ngang)`)
    roles.push({ ma: code, ten: d.ten.trim() })
  })
  for (const m of repeated(roles.map((r) => r.ma))) problems.push(`goi.json: vai trò "${m}" xuất hiện nhiều lần`)
  return roles
}

// The department files goi.json declares, each read as the upload will read it, so a broken file shows in the preview.
function readSources(byName: Map<string, string>, unitCodes: Set<string>, problems: string[]): PackSource[] {
  let declared: unknown
  try { declared = JSON.parse((byName.get('goi.json') ?? '{}').replace(/^\uFEFF/, '')).nguon } catch { return [] }
  if (declared === undefined) return []
  if (!Array.isArray(declared) || declared.length > MAX_SOURCES) { problems.push(`goi.json: nguon phải là danh sách tối đa ${MAX_SOURCES} nguồn`); return [] }
  const sources: PackSource[] = []
  declared.forEach((d: Record<string, unknown> | null | undefined, i) => {
    const at = `goi.json nguồn ${i + 1}`
    const tep = String(d?.tep ?? '').toLowerCase()
    const ten = String(d?.ten ?? '').trim()
    const donVi = String(d?.don_vi ?? '')
    const named = /^nguon-[a-z0-9-]+\.csv$/.test(tep)
    const before = problems.length
    if (!named) problems.push(`${at}: tệp phải tên dạng nguon-<tên>.csv`)
    if (!ten || ten.length > 100) problems.push(`${at}: tên nguồn phải có, tối đa 100 ký tự`)
    if (!unitCodes.has(donVi)) problems.push(`${at}: đơn vị "${donVi}" không có trong don-vi.csv`)
    if (named && !byName.has(tep)) { problems.push(`${at}: thiếu tệp ${tep}`); return }
    if (!named) return
    // The file is checked even when its entry is wrong, so every mistake shows in one preview.
    let rows: number
    try { rows = parseCsv(byName.get(tep)!).rows.length } catch (e) { problems.push(`${tep}: ${(e as Error).message}`); return }
    if (problems.length === before) sources.push({ tep, ten, donVi, soDong: rows, csv: byName.get(tep)! })
  })
  return sources
}

function readUnits(text: string, problems: string[]): PackUnit[] {
  const units = readCsv<'ma_dv' | 'ten' | 'truong'>('don-vi.csv', text, ['ma_dv', 'ten', 'truong'], problems).map((r) => ({ line: r.line, ma: r.ma_dv, ten: r.ten, truong: r.truong }))
  if (units.length > MAX_UNITS) problems.push(`don-vi.csv: tối đa ${MAX_UNITS} đơn vị một lần`)
  for (const u of units) {
    if (!UNIT_CODE.test(u.ma) || u.ma.length > 40) problems.push(`don-vi.csv dòng ${u.line}: mã "${u.ma}" chỉ gồm chữ thường không dấu, số và dấu gạch ngang`)
    if (!u.ten || u.ten.length > 100) problems.push(`don-vi.csv dòng ${u.line}: tên đơn vị phải có, tối đa 100 ký tự`)
  }
  for (const m of repeated(units.map((u) => u.ma))) problems.push(`don-vi.csv: mã "${m}" xuất hiện nhiều lần`)
  return units
}

function readPeople(text: string, unitCodes: Set<string>, roles: Set<string>, problems: string[]): PackPerson[] {
  const people = readCsv<'ma' | 'ho_ten' | 'don_vi' | 'chuc_vu' | 'email' | 'vai_tro'>('nhan-vien.csv', text, ['ma', 'ho_ten', 'don_vi', 'chuc_vu'], problems).map((r) => {
    const hoTen = r.ho_ten.replace(/\s+/g, ' ')
    const cut = hoTen.lastIndexOf(' ')
    return { line: r.line, ma: r.ma, hoTen, firstName: hoTen.slice(cut + 1), lastName: hoTen.slice(0, Math.max(cut, 0)),
      donVi: r.don_vi, chucVu: r.chuc_vu, email: r.email || `${r.ma}@example.com`,
      roles: [...new Set([BASE_ROLE, ...(r.vai_tro ?? '').split(/\s+/).filter(Boolean)])] }
  })
  if (people.length > MAX_PEOPLE) problems.push(`nhan-vien.csv: tối đa ${MAX_PEOPLE} người một lần`)
  for (const p of people) {
    const at = `nhan-vien.csv dòng ${p.line}`
    if (!USERNAME.test(p.ma)) problems.push(`${at}: tên đăng nhập "${p.ma}" chỉ gồm chữ thường không dấu, số và . _ -, từ 3 đến 60 ký tự`)
    if (!p.lastName || p.hoTen.length > 100) problems.push(`${at}: cần cả họ và tên, tối đa 100 ký tự`)
    if (!unitCodes.has(p.donVi)) problems.push(`${at}: đơn vị "${p.donVi}" không có trong don-vi.csv`)
    if (!p.chucVu || p.chucVu.length > 100) problems.push(`${at}: chức vụ phải có, tối đa 100 ký tự`)
    if (!EMAIL.test(p.email)) problems.push(`${at}: email "${p.email}" không hợp lệ`)
    for (const r of p.roles) if (!roles.has(r)) problems.push(`${at}: vai trò "${r}" chưa có trong hệ thống`)
  }
  for (const m of repeated(people.map((p) => p.ma))) problems.push(`nhan-vien.csv: tên đăng nhập "${m}" xuất hiện nhiều lần`)
  for (const m of repeated(people.map((p) => p.email))) problems.push(`nhan-vien.csv: email "${m}" xuất hiện nhiều lần`)
  return people
}

// Digits only: Number('1.000') is 1, which would store a budget a thousand times too small.
const whole = (v: string): number => (/^\d+$/.test(v) ? Number(v) : NaN)

function readBudgets(text: string, unitCodes: Set<string>, problems: string[]): PackBudget[] {
  const budgets = readCsv<'don_vi' | 'han_muc' | 'nguong_truong_phong'>('dinh-muc.csv', text, ['don_vi', 'han_muc', 'nguong_truong_phong'], problems)
    .map((r) => ({ line: r.line, donVi: r.don_vi, hanMuc: whole(r.han_muc), nguong: whole(r.nguong_truong_phong) }))
  for (const b of budgets) {
    const at = `dinh-muc.csv dòng ${b.line}`
    if (!unitCodes.has(b.donVi)) problems.push(`${at}: đơn vị "${b.donVi}" không có trong don-vi.csv`)
    if (!Number.isSafeInteger(b.hanMuc) || b.hanMuc <= 0) problems.push(`${at}: hạn mức phải là số nguyên dương, không có dấu chấm hay phẩy`)
    if (!Number.isSafeInteger(b.nguong) || b.nguong < 0 || b.nguong > b.hanMuc) problems.push(`${at}: ngưỡng phải là số nguyên từ 0 đến hạn mức`)
  }
  for (const m of repeated(budgets.map((b) => b.donVi))) problems.push(`dinh-muc.csv: đơn vị "${m}" xuất hiện nhiều lần`)
  return budgets
}

function readTruyenThong(byName: Map<string, string>, problems: string[]): PackTruyenThong | null {
  let raw: unknown
  try { raw = JSON.parse((byName.get('goi.json') ?? '{}').replace(/^\uFEFF/, '')).truyenThong } catch { return null }
  if (raw === undefined || raw === null) return null
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    problems.push('goi.json: truyenThong phải là một đối tượng cấu hình')
    return null
  }
  const obj = raw as Record<string, unknown>
  const pickStr = (camel: string, snake: string, maxLen: number): string | undefined => {
    const v = obj[camel] !== undefined ? obj[camel] : obj[snake]
    if (v === undefined) return undefined
    if (typeof v !== 'string' || v.trim().length > maxLen) {
      problems.push(`goi.json truyenThong.${camel}: phải là chuỗi tối đa ${maxLen} ký tự`)
      return undefined
    }
    return v.trim()
  }
  const pickArr = (camel: string, snake: string, maxItems: number): string[] | undefined => {
    const v = obj[camel] !== undefined ? obj[camel] : obj[snake]
    if (v === undefined) return undefined
    if (!Array.isArray(v) || v.length > maxItems || !v.every((x) => typeof x === 'string' && x.trim())) {
      problems.push(`goi.json truyenThong.${camel}: phải là danh sách chuỗi tối đa ${maxItems} mục`)
      return undefined
    }
    return v.map((x) => x.trim())
  }
  const cheDoRaw = pickStr('cheDo', 'che_do', 20)
  let cheDo: 'sandbox' | 'facebook' | undefined
  if (cheDoRaw !== undefined) {
    if (cheDoRaw === 'sandbox' || cheDoRaw === 'facebook') cheDo = cheDoRaw
    else problems.push('goi.json truyenThong.cheDo: chỉ nhận "sandbox" hoặc "facebook"')
  }
  const pageName = pickStr('pageName', 'page_name', 120)
  const nguonSlug = pickStr('nguonSlug', 'nguon_slug', 40)
  const quyCheMa = pickStr('quyCheMa', 'quy_che_ma', 60)
  const quyTrinhDuyet = pickStr('quyTrinhDuyet', 'quy_trinh_duyet', 40)
  const quyTrinhKhach = pickStr('quyTrinhKhach', 'quy_trinh_khach', 40)
  const nhomTiepKhach = pickStr('nhomTiepKhach', 'nhom_tiep_khach', 40)
  if (nhomTiepKhach !== undefined && nhomTiepKhach !== '' && !/^[a-z0-9-]{1,40}$/.test(nhomTiepKhach)) {
    problems.push('goi.json truyenThong.nhomTiepKhach: chỉ gồm chữ thường, số và dấu gạch ngang (tối đa 40 ký tự)')
  }
  const batRaw = obj.batKenhKhach !== undefined ? obj.batKenhKhach : obj.bat_kenh_khach
  let batKenhKhach: boolean | undefined
  if (batRaw !== undefined) {
    if (typeof batRaw === 'boolean') batKenhKhach = batRaw
    else problems.push('goi.json truyenThong.batKenhKhach: phải là true hoặc false')
  }
  const nguoiNhanMacDinh = pickStr('nguoiNhanMacDinh', 'nguoi_nhan_mac_dinh', 80)
  const giongVan = pickStr('giongVan', 'giong_van', 500)
  const tuCam = pickArr('tuCam', 'tu_cam', 50)
  const mauTraLoiCongKhai = pickStr('mauTraLoiCongKhai', 'mau_tra_loi_cong_khai', 500)
  const mauDuPhong = pickStr('mauDuPhong', 'mau_du_phong', 500)
  const briefMau = pickArr('briefMau', 'brief_mau', 6)
  return {
    ...(cheDo !== undefined ? { cheDo } : {}),
    ...(pageName !== undefined ? { pageName } : {}),
    ...(nguonSlug !== undefined ? { nguonSlug } : {}),
    ...(quyCheMa !== undefined ? { quyCheMa } : {}),
    ...(quyTrinhDuyet !== undefined ? { quyTrinhDuyet } : {}),
    ...(quyTrinhKhach !== undefined ? { quyTrinhKhach } : {}),
    ...(nhomTiepKhach !== undefined ? { nhomTiepKhach } : {}),
    ...(batKenhKhach !== undefined ? { batKenhKhach } : {}),
    ...(nguoiNhanMacDinh !== undefined ? { nguoiNhanMacDinh } : {}),
    ...(giongVan !== undefined ? { giongVan } : {}),
    ...(tuCam !== undefined ? { tuCam } : {}),
    ...(mauTraLoiCongKhai !== undefined ? { mauTraLoiCongKhai } : {}),
    ...(mauDuPhong !== undefined ? { mauDuPhong } : {}),
    ...(briefMau !== undefined ? { briefMau } : {}),
  }
}

// `roles`, `unitsNow`: the role codes and unit codes the deployment already has.
export function parsePack(files: PackFile[], { roles, unitsNow = [] }: { roles: string[]; unitsNow?: string[] }): ParsedPack {
  const problems: string[] = [], warnings: string[] = []
  const byName = new Map(files.map((f) => [f.name.toLowerCase(), f.content]))
  const isProcessFile = (n: string) => n.endsWith('.bpmn20.xml') || n.endsWith('.dmn')
  const KNOWN = new Set(['goi.json', 'don-vi.csv', 'nhan-vien.csv', 'dinh-muc.csv', 'mo-ta.txt', 'quy-che-truyen-thong.txt'])
  const declaredFiles = (() => { try { return new Set<string>((JSON.parse((byName.get('goi.json') ?? '{}').replace(/^\uFEFF/, '')).nguon ?? []).map((d: Record<string, unknown> | null | undefined) => String(d?.tep ?? '').toLowerCase())) } catch { return new Set<string>() } })()
  for (const n of byName.keys()) if (!KNOWN.has(n) && !isProcessFile(n) && !declaredFiles.has(n)) problems.push(`Không dùng được tệp "${n}"`)
  for (const n of ['don-vi.csv', 'nhan-vien.csv']) if (!byName.has(n)) problems.push(`Thiếu tệp ${n}`)

  const org = byName.has('goi.json') ? readSettings(byName.get('goi.json')!, problems) : null
  const units = byName.has('don-vi.csv') ? readUnits(byName.get('don-vi.csv')!, problems) : []
  const unitCodes = new Set([...units.map((u) => u.ma), ...unitsNow])
  const packRoles = readRoles(byName, problems)
  const people = byName.has('nhan-vien.csv') ? readPeople(byName.get('nhan-vien.csv')!, unitCodes, new Set([...roles, ...packRoles.map((r) => r.ma)]), problems) : []
  for (const r of packRoles) if (!people.some((p) => p.roles.includes(r.ma))) warnings.push(`Vai trò ${r.ten}: chưa có ai giữ, việc gửi tới nhóm này sẽ không ai nhận`)
  const budgets = byName.has('dinh-muc.csv') ? readBudgets(byName.get('dinh-muc.csv')!, unitCodes, problems) : []
  const sources = readSources(byName, unitCodes, problems)
  const plugins = readPlugins(byName, problems)

  const names = new Set(people.map((p) => p.ma))
  for (const u of units) {
    if (u.truong && !names.has(u.truong)) problems.push(`don-vi.csv dòng ${u.line}: trưởng đơn vị "${u.truong}" không có trong nhan-vien.csv`)
    if (!u.truong) warnings.push(`${u.ten}: chưa có trưởng đơn vị, việc của đơn vị này sẽ do Ban Giám đốc duyệt`)
    if (!people.some((p) => p.donVi === u.ma)) warnings.push(`${u.ten}: chưa có nhân sự nào`)
    if (budgets.length && !budgets.some((b) => b.donVi === u.ma)) warnings.push(`${u.ten}: chưa có định mức năm nay`)
  }

  const description = (byName.get('mo-ta.txt') ?? '').replace(/^﻿/, '').trim()
  if (description.includes('�')) problems.push('mo-ta.txt: tệp không phải UTF-8')
  if ([...description].length > DESCRIPTION_MAX) problems.push(`mo-ta.txt: tối đa ${DESCRIPTION_MAX} ký tự`)

  // A package is one BPMN and the DMN files named after it.
  const truyenThong = readTruyenThong(byName, problems)
  const quyCheTruyenThong = (byName.get('quy-che-truyen-thong.txt') ?? '').replace(/^\uFEFF/, '').trim()
  if (byName.has('quy-che-truyen-thong.txt')) {
    if (quyCheTruyenThong.includes('\uFFFD')) problems.push('quy-che-truyen-thong.txt: tệp không phải UTF-8')
    else if (!quyCheTruyenThong || splitClauses(quyCheTruyenThong).length === 0) {
      problems.push('quy-che-truyen-thong.txt: cần ít nhất 1 điều khoản bắt đầu bằng "Điều 1."')
    }
  }

  const processNames = [...byName.keys()].filter(isProcessFile)
  const packages = processNames.filter((n) => n.endsWith('.bpmn20.xml')).map((bpmn) => {
    const key = bpmn.slice(0, -'.bpmn20.xml'.length)
    const members = [bpmn, ...processNames.filter((n) => n.startsWith(`${key}.`) && n.endsWith('.dmn'))]
    return { key, files: files.filter((f) => members.includes(f.name.toLowerCase())).map((f) => ({ name: f.name, content: f.content })) }
  })
  for (const n of processNames) if (!packages.some((p) => p.files.some((f) => f.name.toLowerCase() === n))) problems.push(`Tệp "${n}" không thuộc quy trình nào trong gói`)

  return { org, units, people, budgets, sources, plugins, roles: packRoles, description, truyenThong, quyCheTruyenThong, packages, problems, warnings }
}

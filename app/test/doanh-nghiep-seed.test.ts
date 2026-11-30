// SPDX-License-Identifier: Apache-2.0
// The enterprise seed (app/data/doanh-nghiep/seed.mts): the committed SQL and CSV are exactly what it writes, and the planted
// patterns the EKG demo relies on are there.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { diffVersions, splitClauses } from '../server/ekg/quy-che.ts'
import { createHash } from 'node:crypto'
import { foldText } from '../server/ekg/embed.ts'
import { lessonsOf } from '../server/ekg/bai-hoc.ts'
import { NOW, UNITS, STAFF, ACCOUNTS, CONTACTS, VENDORS, PAYEES, CATEGORIES, ASSETS, BUDGETS, STAGED, history, seedSql, ekgSql, historyCsv, troLySql, quyCheSql, quyCheText, QUY_CHE_LINKS } from '../data/doanh-nghiep/seed.mts'

const file = (p: string): string => readFileSync(new URL(p, import.meta.url), 'utf8')
const digits = (v: unknown): string => String(v).replace(/\D/g, '')
const phone = (v: unknown): string => (String(v).trim().startsWith('+84') ? '0' + digits(v).slice(2) : digits(v))
const rows = history()

test('the committed SQL seed and CSV are what the generator writes (run node app/data/doanh-nghiep/seed.mts)', () => {
  assert.equal(file('../sql/demo/doanh-nghiep/002_du_lieu.sql'), seedSql())
  assert.equal(file('../data/doanh-nghiep/so-chi-cu.csv'), historyCsv())
})

test('the committed 005_tro_ly.sql is what the generator writes, and keeps a question already logged', () => {
  assert.equal(file('../sql/demo/doanh-nghiep/005_tro_ly.sql'), troLySql())
  assert.match(troLySql(), /WHERE NOT EXISTS \(SELECT 1 FROM api\.tro_ly_nhat_ky n WHERE n\.username = v\.username AND n\.cau_hoi = v\.cau_hoi\)/)
  for (const a of ACCOUNTS) assert.ok(new Set(troLySql().match(new RegExp(`'${a.username.replace('.', '\\.')}', '[^']+', '\\{`, 'g'))).size === 1, a.username)
})

test('the fuller catalogs: sizes, no second record of the staged vendor, expiring assets inside 60 days of NOW', () => {
  assert.deepEqual([STAFF.length, CONTACTS.length, VENDORS.length, PAYEES.length, ASSETS.length], [32, 16, 17, 10, 15])
  assert.equal(VENDORS.filter((v) => v.mst === STAGED.vendorTaxCode).length, 1)
  assert.equal(new Set(STAFF.map((s) => s.ma_cb)).size, STAFF.length)
  assert.equal(new Set(CONTACTS.map((c) => phone(c.sdt))).size, CONTACTS.length)
  assert.ok(VENDORS.filter((v) => v.mst !== '9900100004').every((v) => PAYEES.every((p) => p.mst !== v.mst || digits(p.stk) === digits(v.stk))))
  const soon = new Date(NOW).getTime() + 60 * 86_400_000
  assert.ok(ASSETS.filter((a) => a.het_bao_hanh >= NOW && new Date(a.het_bao_hanh).getTime() <= soon).length >= 4)
})

test('the committed 003_ekg.sql is what the generator writes (run node app/data/doanh-nghiep/seed.mts)', () => {
  assert.equal(file('../sql/demo/doanh-nghiep/003_ekg.sql'), ekgSql())
  // A restart never writes the sample mapping over one an administrator re-registered or a head approved.
  assert.match(ekgSql(), /INSERT INTO api\.ekg_nguon [^;]*ON CONFLICT \(view\) DO NOTHING;/)
})

test('the generator is deterministic', () => {
  assert.deepEqual(history(), rows)
})

test('about twelve months of history, all before NOW', () => {
  assert.ok(rows.length >= 500 && rows.length <= 800, `${rows.length} rows`)
  assert.ok(rows.every((r) => r.ngay >= '2025-11-01' && r.ngay < NOW))
  assert.equal(new Set(rows.map((r) => r.ma)).size, rows.length, 'ids are unique')
})

test('Marketing approved 510 000 000 đ of its 600 000 000 đ in 2026, faster each month', () => {
  const mkt = rows.filter((r) => r.don_vi === 'mkt' && r.ket_qua === 'duyet' && r.ngay >= '2026-01-01')
  assert.equal(mkt.reduce((s, r) => s + r.so_tien, 0), 510_000_000)
  assert.equal(BUDGETS.find((b) => b.don_vi === 'mkt' && b.nam === 2026)!.han_muc, 600_000_000)
  const month = (m: string) => mkt.filter((r) => r.ngay.slice(5, 7) === m).reduce((s, r) => s + r.so_tien, 0)
  assert.ok(month('10') > month('06') && month('06') > month('01'))
})

test('the design-software renewals: three approved, each followed by one about 20% higher 9-10 months later', () => {
  const renewals = rows.filter((r) => r.nha_cung_cap === STAGED.vendorTaxCode && r.loai_chi === 'phan-mem').sort((a, b) => a.ngay.localeCompare(b.ngay))
  assert.deepEqual(renewals.map((r) => [r.ngay, r.so_tien, r.ket_qua]), [
    ['2025-11-25', 40_000_000, 'duyet'], ['2025-12-15', 12_000_000, 'duyet'], ['2026-01-12', 8_000_000, 'duyet'],
    ['2026-09-14', 48_000_000, 'duyet'], ['2026-10-03', 14_400_000, 'duyet'], ['2026-10-12', 9_600_000, 'duyet'],
  ])
})

test('the staged vendor shares its phone with an employee outside Marketing', () => {
  const vendor = VENDORS.find((v) => v.mst === STAGED.vendorTaxCode)!
  const twins = CONTACTS.filter((c) => phone(c.sdt) === phone(vendor.sdt))
  assert.deepEqual(twins.map((c) => c.ma_cb), ['NV-KD-03'])
  assert.notEqual(STAFF.find((s) => s.ma_cb === 'NV-KD-03')!.don_vi, 'mkt')
})

test('one vendor three ways: tax code in Mua hàng, bank account only in Kế toán, a typed name in Kho', () => {
  const vendor = VENDORS.find((v) => v.mst === STAGED.vendorTaxCode)!
  const payee = PAYEES.find((p) => digits(p.stk) === digits(vendor.stk))!
  assert.equal(payee.mst, '')
  assert.ok(ASSETS.some((a) => /van khe/i.test(a.ncc_ghi_tay)))
})

test('the licence Kho renews expires 24 days after any install: its SQL dates follow current_date, the others stay fixed', () => {
  const ts003 = ASSETS.find((a) => a.ma_ts === 'TS-003')!
  assert.deepEqual([ts003.ngay_mua, ts003.het_bao_hanh], ['2025-11-25', '2026-11-25'], 'on NOW the demo guard sees these dates')
  assert.match(seedSql(), /\('TS-003', [^\n]*, current_date - 341, current_date \+ 24\)/)
  assert.match(seedSql(), /\('TS-001', [^\n]*'2026-06-02', '2028-06-02'\)/)
})

test('planted inconsistencies: a budget for a unit HR does not have; tp.kho is in Mua hàng but holds the Kho head role', () => {
  assert.ok(BUDGETS.some((b) => !UNITS.some((u) => u.ma_dv === b.don_vi)))
  assert.equal(STAFF.find((s) => s.ma_cb === 'tp.kho')!.don_vi, 'mh')
  assert.ok(ACCOUNTS.find((a) => a.username === 'tp.kho')!.roles.includes('tp-kho'))
})

test('a split purchase under the Kho head threshold', () => {
  const split = rows.filter((r) => r.don_vi === 'kho' && r.nha_cung_cap === '9900100003' && r.ngay >= '2026-06-01' && r.ngay <= '2026-06-14')
  assert.equal(split.length, 3)
  assert.ok(split.every((r) => r.so_tien === 18_000_000))
})

test('rejections for a missing quotation exist in several units', () => {
  const missing = rows.filter((r) => r.ket_qua === 'tu-choi' && r.ly_do === 'Thiếu báo giá')
  assert.ok(new Set(missing.map((r) => r.don_vi)).size >= 3)
})

test('every reference resolves: units, categories, vendors, submitters', () => {
  const units = new Set(UNITS.map((u) => u.ma_dv))
  const people = new Set(STAFF.map((s) => s.ma_cb))
  const codes = new Set(CATEGORIES.map((c) => c.ma))
  assert.ok(STAFF.every((s) => units.has(s.don_vi)))
  assert.ok(CONTACTS.every((c) => people.has(c.ma_cb)))
  assert.ok(ACCOUNTS.every((a) => people.has(a.username)), 'every account has a staff row (usernames are staff ids)')
  for (const r of rows) {
    assert.ok(units.has(r.don_vi) && people.has(r.nguoi_gui) && codes.has(r.loai_chi), r.ma)
    if (/^\d+$/.test(r.nha_cung_cap)) assert.ok(VENDORS.some((v) => v.mst === r.nha_cung_cap), r.ma)
  }
})

test('the enterprise realm holds exactly the ACCOUNTS', { skip: existsSync(new URL('../../platform/keycloak/realm-doanh-nghiep.json', import.meta.url)) ? false : 'platform/ is outside the Docker build context' }, () => {
  const realm = JSON.parse(file('../../platform/keycloak/realm-doanh-nghiep.json')) as { users: Array<{ username: string; serviceAccountClientId?: string; realmRoles: string[] }> }
  const users = realm.users.filter((u) => !u.serviceAccountClientId).map((u) => ({ username: u.username, roles: u.realmRoles.filter((r) => r !== 'default-roles-placetflow').sort() }))
  assert.deepEqual(users.sort((a, b) => a.username.localeCompare(b.username)),
    ACCOUNTS.map((a) => ({ ...a, roles: [...a.roles].sort() })).sort((a, b) => a.username.localeCompare(b.username)))
})

test('fictional names only', () => {
  assert.ok(VENDORS.every((v) => v.ten.endsWith(' (mẫu)') && v.mst.startsWith('99001')))
})

// The lessons demo (EKG spec 5, C6): ten sent-back mua-sam thiet-bi requests appended after the 570 coded rows.
const OLD_CSV_SHA256 = '5ab62c517d5afa90303d7438794929e7e049987bb8314fee4f0d1377a73bae55'
const tokens = (t: string): Set<string> => new Set(foldText(t).split(' '))
const jaccard = (a: string, b: string): number => { const x = tokens(a); const y = tokens(b); return [...x].filter((w) => y.has(w)).length / new Set([...x, ...y]).size }
const planted = rows.slice(570, 580)

test('the 570 coded rows are byte-identical to the old CSV; the planted lesson rows are appended after them', () => {
  assert.equal(createHash('sha256').update(historyCsv().split('\n').slice(0, 571).join('\n') + '\n').digest('hex'), OLD_CSV_SHA256)
  assert.equal(planted.length, 10)
  assert.equal(planted[0].ma, 'SC-0571')
  assert.deepEqual(planted.map((r) => r.ma), planted.map((_, i) => `SC-0${571 + i}`))
  assert.ok(planted.every((r, i) => i === 0 || planted[i - 1].ngay <= r.ngay))
  assert.ok(planted.every((r) => r.quy_trinh === 'mua-sam' && r.loai_chi === 'thiet-bi' && r.so_tien >= 21_000_000 && r.so_tien <= 45_000_000 && !['mkt', 'kho'].includes(r.don_vi)))
  assert.ok(planted.every((r) => ['tu-choi', 'bo-sung'].includes(r.ket_qua) && r.ngay >= '2025-12-01' && r.ngay < NOW))
})

test('the planted paraphrases are one lesson (Jaccard >= 0.6) apart from "Thiếu báo giá"', () => {
  const reasons = [...new Set(planted.map((r) => r.ly_do))]
  assert.equal(reasons.length, 3)
  for (const a of reasons) for (const b of reasons) if (a !== b) assert.ok(jaccard(a, b) >= 0.6, `${a} / ${b}`)
  for (const a of reasons) assert.ok(jaccard(a, 'Thiếu báo giá') < 0.6)
})

test('the planted lesson is field-correlated: at least half of the thiet-bi mua-sam requests above its minimum carry it', () => {
  const min = Math.floor(Math.min(...planted.map((r) => r.so_tien)) / 1e6) * 1e6
  const matching = rows.filter((r) => r.quy_trinh === 'mua-sam' && r.loai_chi === 'thiet-bi' && r.so_tien >= min)
  const carrying = matching.filter((r) => planted.includes(r))
  assert.ok(carrying.length >= 3 && carrying.length / matching.length >= 0.5, `${carrying.length}/${matching.length}`)
})

// Spec 5: the old ledger as the graph function (C1) gives it, grouped by the real lessonsOf.
const lessonRows = (from = '0000-00-00') => rows.filter((r) => r.quy_trinh === 'mua-sam' && r.ngay >= from).map((r) => ({
  key: r.ma, unit: r.don_vi, unit_label: null, category: r.loai_chi, amount: r.so_tien, at: r.ngay,
  reasons: ['tu-choi', 'bo-sung'].includes(r.ket_qua) && r.ly_do ? [{ decision: r.ket_qua, reason: r.ly_do }] : [] }))
const LESSON_OPTIONS = { fields: { category: 'loaiChi', amount: 'soTien' }, categoryLabels: Object.fromEntries(CATEGORIES.map((c) => [c.ma, c.ten])) }

test('the planted lesson is found with a thiet-bi proposal; "Thiếu báo giá" is a lesson without one', () => {
  const lessons = lessonsOf(lessonRows(), LESSON_OPTIONS)
  const planted = lessons.find((l) => l.text.startsWith('Thiết bị'))!
  assert.ok(planted, 'planted lesson')
  assert.equal(planted.requests, 10)
  assert.equal(planted.proposal!.category!.id, 'thiet-bi')
  assert.ok(planted.proposal!.hits / planted.proposal!.matched >= 0.5, `${planted.proposal!.hits}/${planted.proposal!.matched}`)
  const missing = lessons.find((l) => l.text === 'Thiếu báo giá')!
  assert.ok(missing && missing.proposal === null)
  assert.notEqual(missing.ma, planted.ma)
})

test('the committed 004_quy_che.sql is what the generator writes, and writes the regulation only while it does not exist', () => {
  assert.equal(file('../sql/demo/doanh-nghiep/004_quy_che.sql'), quyCheSql())
  assert.match(quyCheSql(), /IF NOT EXISTS \(SELECT 1 FROM api\.quy_che WHERE ma = 'quy-che-chi-tieu'\) THEN/)
  assert.equal(quyCheSql().match(/api\.quy_che_lien_ket_luu/g)!.length, QUY_CHE_LINKS.length)
})

test('the sample regulation has six Điều, links Điều 2, 3, 4 and 6, and leaves Điều 1 and 5 unenforced', () => {
  const v1 = splitClauses(quyCheText())
  assert.deepEqual(v1.map((c) => c.ref), ['Điều 1', 'Điều 2', 'Điều 3', 'Điều 4', 'Điều 5', 'Điều 6'])
  assert.deepEqual([...new Set(QUY_CHE_LINKS.map((l) => l[0]))], ['Điều 2', 'Điều 3', 'Điều 4', 'Điều 6'])
  // Every link target exists in the bundled processes (the generator throws otherwise) and carries the clause's hash.
  const sql = quyCheSql()
  for (const c of v1) assert.equal(sql.includes(`"bam_dieu":"${c.bam}"`), QUY_CHE_LINKS.some((l) => l[0] === c.ref), c.ref)
})

test('the second version changes Điều 4 and adds Điều 7, nothing else', () => {
  const d = diffVersions(splitClauses(quyCheText()), splitClauses(quyCheText('quy-che-chi-tieu-v2.txt')))
  assert.deepEqual(d.filter((x) => x.status !== 'giu').map((x) => [x.ref, x.status]), [['Điều 4', 'doi'], ['Điều 7', 'them']])
})

// The assistant demo (AI làm giúp, K3+K4): three approved laptop purchases of Marketing after the lessons, before 2026.
test('the three laptop purchases of Marketing follow the lessons, before the fuller ledger rows, approved by the director, outside its 2026 budget', () => {
  const laptops = rows.slice(580, 583)
  assert.deepEqual(laptops.map((r) => [r.ma, r.don_vi, r.loai_chi, r.ket_qua, r.nguoi_duyet]), [580, 581, 582].map((n) => [`SC-0${n + 1}`, 'mkt', 'thiet-bi', 'duyet', 'giamdoc']))
  assert.ok(laptops.every((r) => r.ngay < '2026-01-01' && r.so_tien > 50_000_000))
})

// The fuller ledger (appended after SC-0583): nothing for Marketing in 2026, small approved sums so the e2e scripts keep their routing headroom.
test('the rows after SC-0583 leave Marketing alone and keep every unit well under its budget', () => {
  const more = rows.slice(583)
  assert.equal(more.length, 120)
  assert.ok(more.every((r) => r.ma > 'SC-0583' && r.loai_chi !== 'thiet-bi' && r.nha_cung_cap !== STAGED.vendorTaxCode))
  assert.ok(!more.some((r) => r.don_vi === 'mkt' && r.ngay >= '2026-01-01'))
  const spent = (unit: string) => rows.filter((r) => r.don_vi === unit && r.ket_qua === 'duyet' && r.ngay >= '2026-01-01').reduce((s, r) => s + r.so_tien, 0)
  const budget = (unit: string) => BUDGETS.find((b) => b.don_vi === unit && b.nam === 2026)!
  assert.ok(budget('kho').han_muc - spent('kho') > budget('kho').nguong_truong_phong * 3, 'kho stays far above its head threshold')
  for (const unit of ['kd', 'kho', 'ktoan', 'ns', 'mh']) assert.ok(more.filter((r) => r.don_vi === unit && r.ket_qua === 'duyet' && r.ngay >= '2026-01-01').reduce((s, r) => s + r.so_tien, 0) <= (budget(unit).han_muc - spent(unit)) * 0.3, unit)
})

// SPDX-License-Identifier: Apache-2.0
// The enterprise seed (app/data/doanh-nghiep/seed.mjs): the committed SQL and CSV are exactly what it writes, and the planted
// patterns the EKG demo relies on are there.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { diffVersions, splitClauses } from '../server/ekg/quy-che.js'
import { NOW, UNITS, STAFF, ACCOUNTS, CONTACTS, VENDORS, PAYEES, CATEGORIES, ASSETS, BUDGETS, STAGED, history, seedSql, ekgSql, historyCsv, quyCheSql, quyCheText, QUY_CHE_LINKS } from '../data/doanh-nghiep/seed.mjs'

const file = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const digits = (v) => String(v).replace(/\D/g, '')
const phone = (v) => (String(v).trim().startsWith('+84') ? '0' + digits(v).slice(2) : digits(v))
const rows = history()

test('the committed SQL seed and CSV are what the generator writes (run node app/data/doanh-nghiep/seed.mjs)', () => {
  assert.equal(file('../sql/demo/doanh-nghiep/002_du_lieu.sql'), seedSql())
  assert.equal(file('../data/doanh-nghiep/so-chi-cu.csv'), historyCsv())
})

test('the committed 003_ekg.sql is what the generator writes (run node app/data/doanh-nghiep/seed.mjs)', () => {
  assert.equal(file('../sql/demo/doanh-nghiep/003_ekg.sql'), ekgSql())
  // A restart never writes the sample mapping over one an administrator re-registered or a head approved.
  assert.match(ekgSql(), /INSERT INTO api\.ekg_nguon [^;]*ON CONFLICT \(view\) DO NOTHING;/)
})

test('the generator is deterministic', () => {
  assert.deepEqual(history(), rows)
})

test('about twelve months of history, all before NOW', () => {
  assert.ok(rows.length >= 500 && rows.length <= 700, `${rows.length} rows`)
  assert.ok(rows.every((r) => r.ngay >= '2025-11-01' && r.ngay < NOW))
  assert.equal(new Set(rows.map((r) => r.ma)).size, rows.length, 'ids are unique')
})

test('Marketing approved 510 000 000 đ of its 600 000 000 đ in 2026, faster each month', () => {
  const mkt = rows.filter((r) => r.don_vi === 'mkt' && r.ket_qua === 'duyet' && r.ngay >= '2026-01-01')
  assert.equal(mkt.reduce((s, r) => s + r.so_tien, 0), 510_000_000)
  assert.equal(BUDGETS.find((b) => b.don_vi === 'mkt' && b.nam === 2026).han_muc, 600_000_000)
  const month = (m) => mkt.filter((r) => r.ngay.slice(5, 7) === m).reduce((s, r) => s + r.so_tien, 0)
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
  const vendor = VENDORS.find((v) => v.mst === STAGED.vendorTaxCode)
  const twins = CONTACTS.filter((c) => phone(c.sdt) === phone(vendor.sdt))
  assert.deepEqual(twins.map((c) => c.ma_cb), ['NV-KD-03'])
  assert.notEqual(STAFF.find((s) => s.ma_cb === 'NV-KD-03').don_vi, 'mkt')
})

test('one vendor three ways: tax code in Mua hàng, bank account only in Kế toán, a typed name in Kho', () => {
  const vendor = VENDORS.find((v) => v.mst === STAGED.vendorTaxCode)
  const payee = PAYEES.find((p) => digits(p.stk) === digits(vendor.stk))
  assert.equal(payee.mst, '')
  assert.ok(ASSETS.some((a) => /van khe/i.test(a.ncc_ghi_tay)))
})

test('planted inconsistencies: a budget for a unit HR does not have; tp.kho is in Mua hàng but holds the Kho head role', () => {
  assert.ok(BUDGETS.some((b) => !UNITS.some((u) => u.ma_dv === b.don_vi)))
  assert.equal(STAFF.find((s) => s.ma_cb === 'tp.kho').don_vi, 'mh')
  assert.ok(ACCOUNTS.find((a) => a.username === 'tp.kho').roles.includes('tp-kho'))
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
  const realm = JSON.parse(file('../../platform/keycloak/realm-doanh-nghiep.json'))
  const users = realm.users.filter((u) => !u.serviceAccountClientId).map((u) => ({ username: u.username, roles: u.realmRoles.filter((r) => r !== 'default-roles-dxos').sort() }))
  assert.deepEqual(users.sort((a, b) => a.username.localeCompare(b.username)),
    ACCOUNTS.map((a) => ({ ...a, roles: [...a.roles].sort() })).sort((a, b) => a.username.localeCompare(b.username)))
})

test('fictional names only', () => {
  assert.ok(VENDORS.every((v) => v.ten.endsWith(' (mẫu)') && v.mst.startsWith('99001')))
})

test('the committed 004_quy_che.sql is what the generator writes, and writes the regulation only while it does not exist', () => {
  assert.equal(file('../sql/demo/doanh-nghiep/004_quy_che.sql'), quyCheSql())
  assert.match(quyCheSql(), /IF NOT EXISTS \(SELECT 1 FROM api\.quy_che WHERE ma = 'quy-che-chi-tieu'\) THEN/)
  assert.equal(quyCheSql().match(/api\.quy_che_lien_ket_luu/g).length, QUY_CHE_LINKS.length)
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

// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fold, cmpSemver, checkTags, checkVersionRules, checkPlugin, checkPack } from '../src/worker/rules.ts'
import type { PackFile } from '../src/worker/types.ts'

const root = new URL('../../', import.meta.url)
const mst = readFileSync(new URL('catalog/plugins/mst-check/1.0.0/plugin.json', root), 'utf8')
// The repo pack, flattened the way the core's file picker gives it, without staff and with empty heads.
function repoPack(): PackFile[] {
  const dir = new URL('app/goi/doanh-nghiep/', root), proc = new URL('processes/', dir)
  const files = ['goi.json', 'don-vi.csv', 'dinh-muc.csv'].map((name) => ({ name, content: readFileSync(new URL(name, dir), 'utf8') }))
  for (const n of readdirSync(proc).filter((n) => n.endsWith('.bpmn20.xml') || n.endsWith('.dmn'))) files.push({ name: n, content: readFileSync(new URL(n, proc), 'utf8') })
  const units = files.find((f) => f.name === 'don-vi.csv')!
  units.content = units.content.split('\n').map((l, i) => (i === 0 || !l.trim() ? l : l.split(',').slice(0, 2).join(',') + ',')).join('\n')
  return files
}

test('fold makes Vietnamese searchable without marks', () => {
  assert.equal(fold('  Đề nghị MUA SẮM  '), 'de nghi mua sam')
})

test('cmpSemver orders releases and pre-releases', () => {
  assert.equal(cmpSemver('1.0.0', '1.0.1'), -1)
  assert.equal(cmpSemver('1.10.0', '1.9.9'), 1)
  assert.equal(cmpSemver('1.0.0-beta', '1.0.0'), -1)
  assert.equal(cmpSemver('2.0.0', '2.0.0'), 0)
})

test('checkTags wants 1 to 3 known tags', () => {
  assert.deepEqual(checkTags(['ke-toan']), [])
  assert.equal(checkTags([]).length, 1)
  assert.equal(checkTags(['ke-toan', 'mua-sam', 'nhan-su', 'khac']).length, 1)
  assert.equal(checkTags(['la']).length, 1)
})

test('version rules: owner only, new and higher than every approved version', () => {
  assert.deepEqual(checkVersionRules({ uploaderId: 1, owner: null, versions: [], version: '1.0.0' }), [])
  assert.match(checkVersionRules({ uploaderId: 2, owner: 1, versions: [], version: '1.0.0' })[0], /thuộc về người khác/)
  assert.match(checkVersionRules({ uploaderId: 1, owner: 1, versions: [{ version: '1.0.0', status: 'pending' }], version: '1.0.0' })[0], /đã có/)
  assert.match(checkVersionRules({ uploaderId: 1, owner: 1, versions: [{ version: '1.2.0', status: 'approved' }], version: '1.1.0' })[0], /cao hơn 1.2.0/)
})

test('checkPlugin accepts the official manifest with a warning about source and image', () => {
  const r = checkPlugin(mst)
  assert.deepEqual(r.problems, [])
  assert.equal(r.manifest!.id, 'mst-check')
  assert.match(r.warnings[0], /Chưa có mã nguồn hoặc ảnh container/)
})

test('checkPlugin preserves both Canvas operations and rejects a duplicate operation ID', () => {
  const raw = readFileSync(new URL('app/server/plugins/__tests__/fixtures/training-tools.json', root), 'utf8')
  const { manifest, problems } = checkPlugin(raw)
  assert.deepEqual(problems, [])
  assert.ok(manifest?.schema === 2)
  assert.deepEqual(manifest.operations.map((op) => op.id), ['estimate', 'checkCode'])
  const duplicate = { ...manifest, operations: [manifest.operations[0], manifest.operations[0]] }
  assert.match(checkPlugin(JSON.stringify(duplicate)).problems.join(' '), /id bị trùng/)
})

test('checkPlugin passes the core problems through and refuses non-JSON and oversize text', () => {
  assert.ok(checkPlugin('{"schema":3}').problems.some((p) => p.includes('schema phải là 1 hoặc 2')))
  assert.match(checkPlugin('không phải json').problems[0], /JSON/)
  assert.match(checkPlugin(' '.repeat(64 * 1024 + 1)).problems[0], /64 KB/)
})

test('checkPack accepts the trimmed repo pack, adds a header-only nhan-vien.csv, and reads title and three graphs', () => {
  const r = checkPack({ slug: 'doanh-nghiep-thuong-mai', version: '1.0.0', files: repoPack() })
  assert.deepEqual(r.problems, [])
  assert.equal((JSON.parse(r.content) as PackFile[]).find((f) => f.name === 'nhan-vien.csv')!.content, 'ma,ho_ten,don_vi,chuc_vu\n')
  assert.equal(r.title, 'Doanh nghiệp thương mại')
  assert.equal(r.graphs.length, 3)
  assert.ok(r.graphs.every((g) => g.graph.start && g.graph.nodes.length > 1))
})

test('checkPack refuses staff data, unit heads, unknown files, paths and broken XML', () => {
  const base = repoPack()
  const msg = (files: PackFile[]) => checkPack({ slug: 'goi-thu', version: '1.0.0', files }).problems.join('\n')
  assert.match(msg([...base, { name: 'nhan-vien.csv', content: 'ma,ho_ten,don_vi,chuc_vu\nnv1,Nguyễn Văn A,kd,NV\n' }]), /dữ liệu cá nhân/)
  assert.deepEqual(msg([...base, { name: 'nhan-vien.csv', content: 'ma,ho_ten,don_vi,chuc_vu\n' }]), '')
  assert.match(msg(base.filter((f) => f.name !== 'don-vi.csv')), /Thiếu tệp don-vi.csv/)
  assert.match(msg(base.map((f) => (f.name === 'don-vi.csv' ? { ...f, content: 'ma_dv,ten,truong\nkd,Kinh doanh,tp.kd\n' } : f))), /để trống cột truong/)
  assert.match(msg([...base, { name: 'virus.exe', content: 'x' }]), /Không dùng được tệp "virus.exe"/)
  assert.match(msg([...base, { name: 'a/b.dmn', content: '<x/>' }]), /không có thư mục/)
  assert.match(msg([...base, { name: 'hong.bpmn20.xml', content: '<a>' }]), /hong.bpmn20.xml: Tệp XML không đọc được/)
  assert.match(msg(base.filter((f) => !f.name.endsWith('.bpmn20.xml'))), /ít nhất một quy trình/)
  assert.match(msg(base.filter((f) => f.name !== 'goi.json')), /goi.json/)
})

test('checkPack enforces slug, version, count and size limits', () => {
  const base = repoPack()
  assert.match(checkPack({ slug: 'A B', version: '1.0.0', files: base }).problems[0], /Mã gói/)
  assert.match(checkPack({ slug: 'goi-thu', version: 'v1', files: base }).problems[0], /SemVer/)
  const many = Array.from({ length: 41 }, (_, i) => ({ name: `p${i}.dmn`, content: '<x/>' }))
  assert.match(checkPack({ slug: 'goi-thu', version: '1.0.0', files: many }).problems[0], /40 tệp/)
  assert.match(checkPack({ slug: 'goi-thu', version: '1.0.0', files: [...base, { name: 'mo-ta.txt', content: 'x'.repeat(1024 * 1024) }] }).problems[0], /1 MB/)
})

test('pack CSV checks read files the way the core does (separator, quotes, columns by name)', () => {
  const withUnits = (content: string, extra: PackFile[] = []) => checkPack({ slug: 'goi-thu', version: '1.0.0', files: [...repoPack().filter((f) => f.name !== 'don-vi.csv'), { name: 'don-vi.csv', content }, ...extra] })
  const heads = /để trống cột truong/
  assert.ok(!withUnits('ma_dv,ten,truong\nKT,"Kế toán, tài chính",\n').problems.some((p) => heads.test(p)))
  assert.ok(withUnits('ma_dv;ten;truong\nKT;Kế toán;nv.an\n').problems.some((p) => heads.test(p)))
  assert.ok(withUnits('truong,ma_dv,ten\nnv.an,KT,Kế toán\n').problems.some((p) => heads.test(p)))
  const staff = withUnits('ma_dv,ten,truong\nKT,Kế toán,\n', [{ name: 'nhan-vien.csv', content: 'ma;ho_ten;don_vi;chuc_vu\nnv.an;An;KT;\n' }])
  assert.ok(staff.problems.some((p) => /danh sách nhân viên/.test(p)))
})

test('pack refuses case-only duplicate names and a process without a start event', () => {
  const files = repoPack()
  assert.ok(checkPack({ slug: 'goi-thu', version: '1.0.0', files: [...files, { name: 'GOI.JSON', content: '{}' }] }).problems.some((p) => /trùng tên/.test(p)))
  const empty = '<?xml version="1.0"?><definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"><process id="p" name="Rỗng"/></definitions>'
  assert.ok(checkPack({ slug: 'goi-thu', version: '1.0.0', files: [...files, { name: 'rong.bpmn20.xml', content: empty }] }).problems.some((p) => /không có sự kiện bắt đầu/.test(p)))
})

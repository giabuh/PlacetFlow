// SPDX-License-Identifier: Apache-2.0
// Every domain pack in app/goi/ installs on a clean deployment (scripts/cai-goi.sh): its processes pass the validator
// against the clean registry with the clean templates, the committed BPMN is what its specs build, its tables fit
// together, and it says nothing of a school.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { validatePackage } from '../server/workflow/validate.ts'
import { validateSpec } from '../server/builder/spec.ts'
import { normalizeSpec } from '../server/builder/spec-normalize.ts'
import { build, packageFiles } from '../server/builder/build.ts'
import type { ProcessSpec } from '../server/builder/types.ts'
import { availableTemplates } from '../server/workflow/templates.ts'
import { BASE_SOURCES, SOURCES } from './support/test-sources.ts'
import { loadWords, findSchoolWords } from '../eval/school-words.ts'

const root = new URL('../goi/', import.meta.url)
const packs = existsSync(root) ? readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) : []
const skip = packs.length ? false : 'app/goi is absent'
const text = (pack: string, path: string): string => readFileSync(new URL(`${pack}/${path}`, root), 'utf8')
const csv = (pack: string, file: string): { header: string; rows: string[][] } => {
  const [header, ...lines] = text(pack, file).replace(/\r/g, '').split('\n').filter((l) => l.trim())
  return { header, rows: lines.map((l) => l.split(',')) }
}
const CLEAN_TEMPLATES = availableTemplates(false)

test('each pack has its settings and tables with the headers cai-goi.sh reads', { skip }, () => {
  for (const p of packs) {
    const goi = JSON.parse(text(p, 'goi.json'))
    assert.ok(typeof goi.orgName === 'string' && goi.orgName.trim(), `${p}: orgName`)
    assert.ok(!/["$`\\|]/.test(goi.orgName), `${p}: orgName goes into .env through sed: no " $ \` \\ or |`)
    assert.equal(csv(p, 'don-vi.csv').header, 'ma_dv,ten,truong', p)
    assert.equal(csv(p, 'nhan-vien.csv').header, 'ma,ho_ten,don_vi,chuc_vu,vai_tro', p)
    if (existsSync(new URL(`${p}/dinh-muc.csv`, root))) assert.equal(csv(p, 'dinh-muc.csv').header, 'don_vi,han_muc,nguong_truong_phong', p)
  }
})

test('people belong to units of the pack, heads are people of the pack, budgets name its units', { skip }, () => {
  for (const p of packs) {
    const units = new Set(csv(p, 'don-vi.csv').rows.map(([ma]) => ma))
    const people = csv(p, 'nhan-vien.csv').rows
    const names = new Set(people.map(([ma]) => ma))
    for (const [ma, hoTen, donVi, , roles] of people) {
      assert.match(ma, /^(?!service-account-)[a-z0-9._-]{3,60}$/, `${p}: username ${ma}`)
      assert.ok(hoTen.trim().includes(' '), `${p}: ${ma} needs a family and a given name`)
      assert.ok(units.has(donVi), `${p}: ${ma} is in unknown unit ${donVi}`)
      assert.ok(roles.split(' ').includes('nhan-vien'), `${p}: ${ma} must be nhan-vien to start requests`)
    }
    for (const [ma, , truong] of csv(p, 'don-vi.csv').rows) if (truong) assert.ok(names.has(truong), `${p}: head of ${ma} is not a person of the pack`)
    if (existsSync(new URL(`${p}/dinh-muc.csv`, root))) {
      for (const [donVi, hanMuc, nguong] of csv(p, 'dinh-muc.csv').rows) {
        assert.ok(units.has(donVi), `${p}: budget of unknown unit ${donVi}`)
        // 0: every request of that unit goes to Ban Giám đốc.
        assert.ok(Number(nguong) >= 0 && Number(nguong) <= Number(hanMuc), `${p}: ${donVi} threshold within the budget`)
      }
    }
  }
})

test('the processes of each pack are valid on a clean deployment and are what their specs build', { skip }, () => {
  for (const p of packs) {
    const dir = `${p}/processes/`
    const specs = readdirSync(new URL(`${dir}specs/`, root))
    assert.ok(specs.length > 0, `${p}: no process`)
    for (const f of specs) {
      const spec = normalizeSpec(JSON.parse(text(p, `processes/specs/${f}`))) as ProcessSpec
      assert.deepEqual(validateSpec(spec, { sources: BASE_SOURCES, templates: CLEAN_TEMPLATES }), [], `${p}/${f}`)
      // scripts/build-bundled.mts app/goi/<pack>/processes rewrites them; a stale file would deploy an older process.
      const files = packageFiles(spec.key, build(spec, SOURCES))
      for (const { name, xml } of files) assert.equal(text(p, `processes/${name}`), xml, `${p}: rebuild ${name}`)
      const pkg = { bpmn: files.find((x) => x.name.endsWith('.bpmn20.xml'))!.xml, dmns: files.filter((x) => x.name.endsWith('.dmn')).map((x) => x.xml) }
      assert.equal(validatePackage(pkg, BASE_SOURCES, CLEAN_TEMPLATES).key, spec.key, `${p}/${f}`)
    }
  }
})

test('a pack mentions nothing of a school', { skip }, () => {
  const words = loadWords(new URL('../examples/school-words.txt', import.meta.url))
  for (const p of packs) {
    for (const f of ['goi.json', 'don-vi.csv', 'nhan-vien.csv', ...readdirSync(new URL(`${p}/processes/specs/`, root)).map((s) => `processes/specs/${s}`)]) {
      assert.deepEqual(findSchoolWords(text(p, f), words), [], `${p}/${f}`)
    }
  }
})

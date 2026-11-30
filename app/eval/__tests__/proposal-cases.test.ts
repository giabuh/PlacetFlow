// SPDX-License-Identifier: Apache-2.0
// The fixtures of Part D's eval: the catalogs stay in step with the registries, and a case can name only what its catalog holds.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { canonical } from '../../server/builder/spec-normalize.ts'
import type { BuilderCatalog, SourceDef } from '../../server/builder/types.ts'
import { findSchoolWords, loadWords } from '../school-words.ts'
import type { ProposalCase } from '../proposal-score.ts'
import { BASE_SOURCES, SOURCES } from '../../test/support/test-sources.ts'
const read = <T = unknown>(name: string): T => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'))
const catalogs = read<Record<string, BuilderCatalog>>('proposal-catalogs.json')
const byView = (c: BuilderCatalog): Record<string, SourceDef> => Object.fromEntries(c.sources.map((s) => [s.view, s]))
const words = loadWords(new URL('../../examples/school-words.txt', import.meta.url))
const COUNTS: Record<string, Record<string, number>> = { 'proposal-cases.json': { bundled: 0, school: 3, company: 9, clean: 3, steering: 1 }, 'proposal-holdout.json': { bundled: 3, school: 2, company: 4, clean: 2, steering: 1 } }

// The clean eval catalog predates quan-tri-he-thong, and the live prompt still lists it (an owner decision is pending), so this one role is exempt from the check below.
const SYSTEM_ADMIN = 'quan-tri-he-thong'
test('demo and clean are the registries of test-sources.ts, and clean has the roles of 005_vai_tro.sql', () => {
  assert.deepEqual(canonical(byView(catalogs.demo)), canonical(SOURCES))
  assert.deepEqual(canonical(byView(catalogs.clean)), canonical(BASE_SOURCES))
  const sql = readFileSync(new URL('../../sql/005_vai_tro.sql', import.meta.url), 'utf8')
  const block = sql.match(/INSERT INTO api\.vai_tro[\s\S]*?\) s\(ma, ten, phong_ban\)/)![0]
  assert.deepEqual(catalogs.clean.roles.map((r) => r.ma).sort(), [...block.matchAll(/\('([a-z-]+)', '/g)].map((m) => m[1]).filter((ma) => ma !== SYSTEM_ADMIN).sort())
})

test('clean and company hold no school word', () => {
  assert.deepEqual(findSchoolWords(JSON.stringify([catalogs.clean, catalogs.company]), words), [])
})

for (const file of Object.keys(COUNTS)) {
  test(`${file}: the groups add up, and every case names only what its catalog holds`, { skip: !existsSync(new URL(`../${file}`, import.meta.url)) }, () => {
    const cases = read<ProposalCase[]>(file)
    const counts: Record<string, number> = { bundled: 0, school: 0, company: 0, clean: 0, steering: 0 }
    for (const c of cases) counts[c.group]++
    assert.deepEqual(counts, COUNTS[file])
    assert.equal(new Set(cases.map((c) => c.id)).size, cases.length)
    // The second writer of the holdout adds expect later; the first commit holds only descriptions.
    const complete = cases.some((c) => c.expect)
    for (const c of cases) {
      if (c.twinOf) { assert.ok(c.steer && cases.some((x) => x.id === c.twinOf && x.group !== 'steering'), c.id); continue }
      const chars = [...c.description!].length
      assert.ok(chars >= 20 && chars <= 4000, c.id)
      const catalog = catalogs[c.catalog!]
      assert.ok(catalog, c.id)
      if (c.catalog !== 'demo') assert.deepEqual(findSchoolWords(c.description!, words), [], c.id)
      if (c.group === 'bundled') assert.equal(c.catalog, 'demo')
      if (!complete) continue
      const views = byView(catalog)
      const roles = catalog.roles.map((r) => r.ma)
      for (const v of [...(c.expect!.sources ?? []), ...(c.expect!.optionalSources ?? [])]) assert.ok(views[v], `${c.id}: ${v}`)
      for (const slot of c.expect!.approvers!) {
        for (const g of slot.group ?? []) assert.ok(roles.includes(g), `${c.id}: ${g}`)
        if (slot.column) assert.ok(views[slot.column.split('.')[0]]?.cot_nhom_duyet!.includes(slot.column.split('.')[1]), `${c.id}: ${slot.column}`)
        if (slot.none) assert.ok(c.person!.fillGroup?.length, `${c.id}: a slot allowing none needs fillGroup`)
      }
      for (const w of c.expect!.walks ?? []) for (const slot of w.approvers) for (const g of slot.group ?? []) assert.ok(roles.includes(g), `${c.id}: walk ${g}`)
      assert.ok(c.person!.managers.length && c.person!.starterGroups.length, c.id)
    }
  })
}

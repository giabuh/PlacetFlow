// SPDX-License-Identifier: Apache-2.0
// Pins what checkGraph says about the bundled processes and de-nghi-chung (spec §6.6); findings.json holds the warnings.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { packageToGraph } from '../codec.ts'
import { checkGraph, checkGraphShape } from '../check.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { CanvasFinding, CanvasReadPackage } from '../types.ts'

const ROLES = ['ban-giam-doc', 'ctsv', 'giang-vien', 'nhan-vien', 'phong-a', 'phong-dao-tao', 'sinh-vien']
const ctx = { sources: SOURCES, templates: availableTemplates(), roles: ROLES, callerGroups: [], isNewKey: false }
const file = (dir: string, name: string): string => readFileSync(new URL(`${dir}${name}`, import.meta.url), 'utf8')
const pkgOf = (dir: string, key: string, parts: string[]): CanvasReadPackage => ({ bpmn: file(dir, `${key}.bpmn20.xml`), dmns: parts.map((p) => ({ name: `${key}.${p}.dmn`, xml: file(dir, `${key}.${p}.dmn`) })) })
const PACKAGES: Record<string, CanvasReadPackage> = {
  'duyet-de-cuong': pkgOf('../../../processes/', 'duyet-de-cuong', ['dieu-kien']),
  'duyet-to-trinh': pkgOf('../../../processes/', 'duyet-to-trinh', ['cap-duyet', 'dieu-kien']),
  'xac-nhan-sinh-vien': pkgOf('../../../processes/', 'xac-nhan-sinh-vien', ['dieu-kien']),
  'de-nghi-chung': pkgOf('../../../examples/de-nghi-chung/', 'de-nghi-chung', ['dieu-kien']),
}
const EXPECTED: Record<string, { code: string; node?: string; var?: string }[]> = JSON.parse(file('./fixtures/', 'findings.json'))
const pick = ({ code, node, var: v }: CanvasFinding) => ({ code, ...(node != null && { node }), ...(v != null && { var: v }) })
const run = (key: string) => {
  const { graph } = packageToGraph(PACKAGES[key], { sources: SOURCES, templates: ctx.templates })
  return { graph, findings: checkGraph(graph, ctx).findings }
}

for (const key of Object.keys(PACKAGES)) {
  test(`${key}: well-formed, no errors, expected warnings`, () => {
    const { graph, findings } = run(key)
    assert.equal(checkGraphShape(graph).ok, true)
    assert.deepEqual(findings.filter((f) => f.severity === 'error'), [])
    assert.deepEqual(findings.filter((f) => f.severity === 'warning').map(pick), EXPECTED[key])
  })
}

test('the two named warnings are present', () => {
  assert.ok(EXPECTED['duyet-to-trinh'].some((f) => f.code === 'group-may-be-empty' && f.node === 'tpReview'))
  assert.ok(EXPECTED['xac-nhan-sinh-vien'].some((f) => f.code === 'not-found-unhandled' && f.var === 'hm_found'))
})

// The brief expected [], but minimal.json reaches Issue from the approval with no lookup/rule after it, so no-recheck is a correct reading.
test('minimal.json has only the no-recheck warning', () => {
  const graph = JSON.parse(file('./fixtures/', 'minimal.json'))
  assert.deepEqual(checkGraph(graph, ctx).findings.map(pick), [{ code: 'no-recheck', node: 'issue1' }])
})

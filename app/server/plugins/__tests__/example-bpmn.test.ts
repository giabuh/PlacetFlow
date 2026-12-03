// SPDX-License-Identifier: Apache-2.0
// plugins/mst-check/example is a real package: it must keep validating and reading back as the codec evolves.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { validatePackage } from '../../workflow/validate.ts'
import { packageToGraph } from '../../canvas/read.ts'
import { checkGraph } from '../../canvas/check.ts'
import { topicOf } from '../manifest.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'

const root = new URL('../../../../', import.meta.url)
// The image build copies only app/, so plugins/ is not there (as test/governance.test.ts does).
const skip = existsSync(new URL('docker-compose.yml', root)) ? false : 'repo root is outside the Docker build context'
const at = (p: string) => readFileSync(new URL(`plugins/mst-check/${p}`, root), 'utf8')
const M = skip ? null : JSON.parse(at('plugin.json'))
const bpmn = skip ? '' : at('example/kiem-tra-nha-cung-cap.bpmn20.xml')
const base = { sources: SOURCES, templates: availableTemplates(), roles: null, callerGroups: [] as string[], isNewKey: false }

test('the example process passes validatePackage with the mst-check manifest enabled', { skip }, () => {
  assert.doesNotThrow(() => validatePackage({ bpmn, dmns: [] }, SOURCES, undefined, new Map([[topicOf(M), M]])))
})

test('the example reads back as a canvas graph; without the plugin the only error is plugin-missing', { skip }, () => {
  const { graph } = packageToGraph({ bpmn, dmns: [] }, base)
  assert.equal(graph.viewOnly, null)
  assert.ok(graph.nodes.some((n) => n.kind === 'plugin'))
  const errs = (ctx: Parameters<typeof checkGraph>[1]) => checkGraph(graph, ctx).findings.filter((f) => f.severity === 'error').map((f) => f.code)
  assert.deepEqual([...new Set(errs({ ...base, plugins: new Map() }))], ['plugin-missing'])
  assert.deepEqual(errs({ ...base, plugins: new Map([[topicOf(M), M]]) }), [])
})

// SPDX-License-Identifier: Apache-2.0
// plugins/mst-check/example is a real package: it must keep validating and reading back as the codec evolves.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { validatePackage } from '../../workflow/validate.js'
import { packageToGraph } from '../../canvas/read.js'
import { checkGraph } from '../../canvas/check.js'
import { topicOf } from '../manifest.js'
import { availableTemplates } from '../../workflow/templates.js'
import { SOURCES } from '../../../test/support/test-sources.js'

const at = (p) => readFileSync(new URL(`../../../../plugins/mst-check/${p}`, import.meta.url), 'utf8')
const M = JSON.parse(at('plugin.json'))
const bpmn = at('example/kiem-tra-nha-cung-cap.bpmn20.xml')
const base = { sources: SOURCES, templates: availableTemplates(), roles: null, callerGroups: [], isNewKey: false }

test('the example process passes validatePackage with the mst-check manifest enabled', () => {
  assert.doesNotThrow(() => validatePackage({ bpmn, dmns: [] }, SOURCES, undefined, new Map([[topicOf(M), M]])))
})

test('the example reads back as a canvas graph; without the plugin the only error is plugin-missing', () => {
  const { graph } = packageToGraph({ bpmn, dmns: [] }, base)
  assert.equal(graph.viewOnly, null)
  assert.ok(graph.nodes.some((n) => n.kind === 'plugin'))
  const errs = (ctx) => checkGraph(graph, ctx).findings.filter((f) => f.severity === 'error').map((f) => f.code)
  assert.deepEqual([...new Set(errs({ ...base, plugins: new Map() }))], ['plugin-missing'])
  assert.deepEqual(errs({ ...base, plugins: new Map([[topicOf(M), M]]) }), [])
})

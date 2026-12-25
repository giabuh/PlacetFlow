// SPDX-License-Identifier: Apache-2.0
// The steps on the page of a case after its sender answered a question.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseXml } from '../../workflow/bpmn.ts'
import { flowGraph } from '../../workflow/progress.ts'
import { caseSteps } from '../steps.ts'

const graph = flowGraph(parseXml(readFileSync(new URL('../../../processes/doanh-nghiep/mua-sam.bpmn20.xml', import.meta.url), 'utf8')))
const trail = [{ step: 'Trưởng phòng duyệt', by: 'tp', byName: 'Trần Minh', at: '2026-12-01T02:00:00Z', decision: 'bo-sung', comment: 'Mấy cái?' }]
const facts = { trail, finished: [], answers: [{ at: '2026-12-01T03:00:00Z' }], current: null, ended: false, approved: false }
const steps = (viewer: object, over: object = {}) => caseSteps(graph, { ...facts, ...over }, { username: 'nv', whole: true, limited: false, sender: true, own: new Set(), ...viewer }).map((s) => [s.id, s.state, s.byName])

test('the answer stands after the question, and whoever asked comes next', () => {
  assert.deepEqual(steps({}).slice(0, 3), [['tpReview', 'done', 'Trần Minh'], ['supplement', 'done', 'Bạn'], ['tpReview', 'next', undefined]])
  assert.deepEqual(steps({}, { current: 'tpReview' }).slice(1, 3), [['supplement', 'done', 'Bạn'], ['tpReview', 'current', undefined]])
  assert.deepEqual(steps({ username: 'ql', sender: false })[1], ['supplement', 'done', undefined], 'nobody else is told that it was them')
})

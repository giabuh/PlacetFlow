// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { walkPath, walkMarks } from './flow-walk.js'

const GRAPH = {
  start: 'start',
  nodes: [
    { id: 'start', kind: 'startEvent' }, { id: 'lookup', kind: 'serviceTask' }, { id: 'tbm', kind: 'userTask', review: true },
    { id: 'bgd', kind: 'userTask', review: true }, { id: 'issue', kind: 'serviceTask', issue: true },
    { id: 'end-approved', kind: 'endEvent' }, { id: 'end-rejected', kind: 'endEvent' }, { id: 'gw', kind: 'exclusiveGateway' },
  ],
  edges: [
    { from: 'start', to: 'lookup' }, { from: 'lookup', to: 'gw' }, { from: 'gw', to: 'tbm' }, { from: 'gw', to: 'bgd' },
    { from: 'tbm', to: 'bgd' }, { from: 'tbm', to: 'end-rejected' }, { from: 'bgd', to: 'issue' }, { from: 'bgd', to: 'end-rejected' },
    { from: 'issue', to: 'end-approved' },
  ],
}

test('the path follows the arrows from the start through the answered steps to the approved end', () => {
  assert.deepEqual(walkPath(GRAPH, [{ id: 'tbm' }, { id: 'bgd' }, { id: 'issue' }]),
    ['start', 'lookup', 'gw', 'tbm', 'bgd', 'issue', 'end-approved'])
})

test('a person the run skipped is never walked through, even when that way is as short', () => {
  assert.deepEqual(walkPath(GRAPH, [{ id: 'bgd' }, { id: 'issue' }]), ['start', 'lookup', 'gw', 'bgd', 'issue', 'end-approved'])
})

test('without arrows between two waypoints, the path jumps straight on', () => {
  const graph = { ...GRAPH, edges: [] }
  assert.deepEqual(walkPath(graph, [{ id: 'tbm' }, { id: 'issue' }]), ['start', 'tbm', 'issue', 'end-approved'])
})

test('ids the diagram does not know are dropped; nothing to walk without steps or graph', () => {
  assert.deepEqual(walkPath({ ...GRAPH, edges: [] }, [{ id: 'cu' }, { id: 'issue' }]), ['start', 'issue', 'end-approved'])
  assert.deepEqual(walkPath(GRAPH, []), [])
  assert.deepEqual(walkPath(null, [{ id: 'tbm' }]), [])
  assert.deepEqual(walkPath({ start: 's', nodes: [{ id: 's' }, { id: 'a' }] }, [{ id: 'a' }]), ['s', 'a'])
})

test('marks: passed boxes numbered in order, the last revealed is here until the walk ends', () => {
  const path = ['start', 'tbm', 'issue', 'end-approved']
  assert.deepEqual([...walkMarks(path, 0)], [])
  assert.deepEqual([...walkMarks(path, 2)], [['start', { state: 'passed', order: 1 }], ['tbm', { state: 'here', order: 2 }]])
  assert.deepEqual([...walkMarks(path, 4).values()].map((m) => m.state), ['passed', 'passed', 'passed', 'passed'])
})

test('marks follow the drawn boxes: two ids in one box count once', () => {
  const resolve = (id) => (id === 'lookup' || id === 'screen' ? 'group-1' : id)
  const marks = walkMarks(['start', 'lookup', 'screen', 'tbm'], 4, resolve)
  assert.deepEqual([...marks.keys()], ['start', 'group-1', 'tbm'])
  assert.equal(marks.get('tbm').order, 3)
  assert.equal(walkMarks(['x'], 1, () => null).size, 0)
})

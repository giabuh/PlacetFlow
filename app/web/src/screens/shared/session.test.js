// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as X from './session.js'
import { sameGraph } from './graph-equal.js'
import { CATALOG } from '../designer/test-catalog.js'

const memory = (initial = {}) => {
  const data = new Map(Object.entries(initial))
  return { data, getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, v) }, removeItem: (k) => { data.delete(k) } }
}
const clock = () => {
  let fn = null
  return { setTimeout: (f) => { fn = f; return 1 }, clearTimeout: () => { fn = null }, fire: () => { const f = fn; fn = null; f?.() } }
}
const SPEC = { name: 'A' }

test('a damaged draft is dropped, not fatal', () => {
  assert.equal(X.draftKey('an.nv', undefined), 'dxos.thietKe.an.nv.+moi')
  assert.notEqual(X.draftKey('an', 'moi'), X.draftKey('an', undefined), 'a process named "Mới" has the key moi, and does not share the slot of a new one')
  for (const bad of ['{not json', '{"spec":null,"baseVersion":1}', '{"baseVersion":1}', '"text"']) {
    const s = memory({ k: bad })
    assert.equal(X.readDraft(s, 'k'), null)
    assert.equal(s.data.has('k'), false)
  }
  assert.deepEqual(X.readDraft(memory({ k: JSON.stringify({ spec: SPEC, baseVersion: null }) }), 'k'), { spec: SPEC, baseVersion: null })
})

test('the offer: nothing to restore when equal to the server, and a warning when the server moved on', () => {
  assert.equal(X.restoreOffer(null, { spec: SPEC, version: 3 }), null)
  assert.equal(X.restoreOffer({ spec: SPEC, baseVersion: 3 }, { spec: SPEC, version: 3 }), null)
  assert.equal(X.restoreOffer({ spec: { name: 'B' }, baseVersion: 3 }, { spec: SPEC, version: 3 }).moved, false)
  const moved = X.restoreOffer({ spec: { name: 'B' }, baseVersion: 3 }, { spec: SPEC, version: 5 })
  assert.deepEqual([moved.moved, moved.from, moved.to, moved.draft.baseVersion], [true, 3, 5, 3])
  assert.equal(X.restoreOffer({ spec: { name: 'B' }, baseVersion: null }, null).moved, false)
})

test('autosave writes the last draft after the delay; flush writes at once, and nothing when nothing is pending', () => {
  const storage = memory()
  const timers = clock()
  const save = X.createAutosave({ storage, key: 'k', timers })
  save.flush()
  assert.equal(storage.data.size, 0)
  save.schedule({ spec: { name: 'A' }, baseVersion: 1 })
  save.schedule({ spec: { name: 'B' }, baseVersion: 1 })
  assert.equal(storage.data.size, 0)
  timers.fire()
  assert.equal(JSON.parse(storage.getItem('k')).spec.name, 'B')
  save.schedule({ spec: { name: 'C' }, baseVersion: 1 })
  save.flush()
  assert.equal(JSON.parse(storage.getItem('k')).spec.name, 'C')
})

test('after a deploy no timer or flush can bring the draft back', () => {
  const storage = memory({ k: 'old' })
  const timers = clock()
  const save = X.createAutosave({ storage, key: 'k', timers })
  save.schedule({ spec: SPEC, baseVersion: 1 })
  save.clear()
  timers.fire()
  save.schedule({ spec: SPEC, baseVersion: 1 })
  save.flush()
  assert.equal(storage.data.has('k'), false)
})

test('a full or blocked storage is reported, not thrown; only a 409 is a conflict', () => {
  let failed = 0
  const save = X.createAutosave({ storage: { ...memory(), setItem: () => { throw new Error('quota') } }, key: 'k', timers: clock(), onFail: () => { failed++ } })
  save.schedule({ spec: SPEC, baseVersion: 1 })
  save.flush()
  assert.equal(failed, 1)
  assert.deepEqual(X.conflictFrom(Object.assign(new Error('Có bản mới'), { status: 409, body: { version: 7 } })), { version: 7, message: 'Có bản mới' })
  assert.equal(X.conflictFrom(Object.assign(new Error('x'), { status: 403 })), null)
})

test('Chạy thử: values typed by kind, a key sent only for a non-personal source, blanks block, defaults read as labels', () => {
  const spec = { fields: [{ id: 'title', name: 'Nội dung', type: 'string', required: true }, { id: 'tien', name: 'Số tiền', type: 'long', required: true }], lookups: [{ name: 'hs', view: 'ho_so', column: 'ma', from: 'initiator' }, { name: 'dm', view: 'dinh_muc', column: 'don_vi', from: 'hs_ma' }] }
  const inputs = X.tryInputs(spec, CATALOG)
  assert.deepEqual(inputs.lookups.map((l) => [l.name, l.ownRecord, l.keyable]), [['hs', true, false], ['dm', false, true]])
  const state = { ...X.emptyTry(), values: { title: 'A', tien: '50.000' }, columns: { dm_con_lai: '9', hs_ten: '' }, found: { hs: false }, readKeys: { hs: 'nguoi-khac', dm: 'hanh-chinh' } }
  const body = X.tryBody({ key: 'k' }, inputs, state)
  assert.deepEqual([body.values, body.looked, body.readKeys, 'useOwnRecord' in body], [{ title: 'A', tien: 50000 }, { hs_found: false, dm_found: true, dm_con_lai: 9 }, { dm: 'hanh-chinh' }, false])
  assert.equal(X.tryBody({}, inputs, { ...state, useOwnRecord: true }).useOwnRecord, true)
  assert.deepEqual(X.missingValues(inputs, { ...X.emptyTry(), values: { title: ' ' } }), ['Nội dung', 'Số tiền'])
  assert.deepEqual(X.defaultedLabels({ defaults: ['dm_con_lai', 'khong_co'] }, inputs), ['Định mức: Còn lại'])
})

test('a draft the form could not show is not offered', () => {
  const whole = { specVersion: 1, name: 'A', managers: [], fields: [], lookups: [], rules: [], approvals: [], document: { template: '' } }
  assert.equal(X.draftFits({ spec: whole, baseVersion: 3 }), true)
  assert.equal(X.draftFits({ spec: whole, baseVersion: null }), true)
  assert.equal(X.draftFits({ spec: SPEC, baseVersion: 3 }), false)
  assert.equal(X.draftFits({ spec: { ...whole, fields: 'x' }, baseVersion: 3 }), false)
  assert.equal(X.draftFits({ spec: { ...whole, document: null }, baseVersion: 3 }), false)
  assert.equal(X.draftFits({ spec: whole, baseVersion: '3' }), false)
})

test('Chạy thử never heads a block with the id of a source the catalog no longer has', () => {
  const inputs = X.tryInputs({ fields: [], lookups: [{ name: 'cu', view: 'nguon_cu', column: 'ma', from: 'initiator' }, { name: 'hs', view: 'ho_so', column: 'ma', from: 'initiator' }] }, CATALOG)
  assert.deepEqual(inputs.lookups.map((l) => l.label), ['Hồ sơ nhân viên'])
})

test('a write that works again clears the warning', () => {
  const failing = { ...memory(), broken: true }
  const storage = { ...failing, setItem: (k, v) => { if (storage.broken) throw new Error('quota'); failing.setItem(k, v) } }
  const seen = []
  const save = X.createAutosave({ storage, key: 'k', timers: clock(), onFail: () => seen.push('fail'), onSaved: () => seen.push('saved') })
  save.schedule({ spec: SPEC, baseVersion: 1 })
  save.flush()
  storage.broken = false
  save.schedule({ spec: SPEC, baseVersion: 1 })
  save.flush()
  assert.deepEqual(seen, ['fail', 'saved'])
})

test('a draft remembers the version it was told it would replace', () => {
  const offer = X.restoreOffer({ spec: { name: 'B' }, baseVersion: 5, overwrites: 5 }, { spec: SPEC, version: 5 })
  assert.deepEqual([offer.moved, offer.overwrites], [false, 5])
  assert.equal(X.restoreOffer({ spec: { name: 'B' }, baseVersion: 3 }, { spec: SPEC, version: 3 }).overwrites, null)
  const whole = { managers: [], fields: [], lookups: [], rules: [], approvals: [], document: {} }
  assert.equal(X.draftFits({ spec: whole, baseVersion: 5, overwrites: 5 }), true)
  assert.equal(X.draftFits({ spec: whole, baseVersion: 5, overwrites: 'x' }), false)
})

test('what a 409 is depends on the base it answered', () => {
  assert.equal(X.conflictKind({ version: null }, 3), 'gone')
  assert.equal(X.conflictKind({ version: 5 }, 3), 'newer')
  assert.equal(X.conflictKind({ version: 5 }, 7), 'ahead')
  assert.equal(X.conflictKind({ version: 5 }, null), 'taken')
})

test('a step names its group by label, and never by id', () => {
  const group = (step) => X.groupLabel(step, CATALOG, 'không có trong danh mục')
  assert.equal(group({ id: 'buoc1Review', group: 'ban-giam-doc' }), 'Ban Giám đốc')
  assert.equal(group({ id: 'buoc1Review', group: 'hanh-chinh, ban-giam-doc' }), 'Hành chính, Ban Giám đốc')
  assert.equal(group({ id: 'buoc1Review', group: 'la-hoac' }), 'không có trong danh mục')
  assert.equal(group({ id: 'buoc1Review', group: '' }), 'không có trong danh mục', 'a marked step whose column came back empty')
  assert.equal(group({ id: 'issue', group: '' }), '', 'issuing is nobody\'s step')
})

const GRAPH = { format: 'dxos-canvas/1', nodes: [], edges: [], notes: [], tables: [], lookups: [] }
const KEEP = { payloadKey: 'graph' }

test('canvas drafts: payloadKey graph reads, fits and restores the graph', () => {
  const store = { getItem: () => JSON.stringify({ graph: GRAPH, baseVersion: 2 }), removeItem() {} }
  assert.deepEqual(X.readDraft(store, 'k', { payloadKey: 'graph', fits: (d) => X.draftFits(d, KEEP) }).graph, GRAPH)
  assert.equal(X.readDraft(store, 'k'), null, 'a graph draft is not a form draft')
  assert.equal(X.draftFits({ graph: GRAPH, baseVersion: 2 }, KEEP), true)
  assert.equal(X.draftFits({ graph: { ...GRAPH, format: 'x' }, baseVersion: 2 }, KEEP), false)
  assert.equal(X.draftFits({ graph: { ...GRAPH, notes: null }, baseVersion: 2 }, KEEP), false)
  assert.equal(X.draftFits({ graph: GRAPH, baseVersion: 'x' }, KEEP), false)
  assert.equal(X.draftFits({ graph: GRAPH, baseVersion: 2, overwrites: 1.5 }, KEEP), false)
  let removed = false
  const bad = { getItem: () => JSON.stringify({ graph: { ...GRAPH, format: 'x' }, baseVersion: 2 }), removeItem: () => { removed = true } }
  assert.equal(X.readDraft(bad, 'k', { payloadKey: 'graph', fits: (d) => X.draftFits(d, KEEP) }), null)
  assert.equal(removed, true)
  assert.equal(X.draftKey('an', null, 'canvas'), 'dxos.canvas.an.+moi')
  assert.equal(X.draftKey('an', 'mua'), 'dxos.thietKe.an.mua')
})

test('canvas drafts: restoreOffer treats a moved block as the same graph', () => {
  const moved = { ...GRAPH, nodes: [{ id: 'n1', position: { x: 9, y: 9 } }] }
  const server = { graph: { ...GRAPH, nodes: [{ id: 'n1', position: { x: 0, y: 0 } }] }, version: 3 }
  assert.equal(X.restoreOffer({ graph: moved, baseVersion: 3 }, server, { payloadKey: 'graph', same: sameGraph }), null)
  assert.ok(X.restoreOffer({ graph: moved, baseVersion: 3 }, server, { payloadKey: 'graph' }), 'by default the wire compare sees the move')
  assert.equal(X.restoreOffer({ graph: moved, baseVersion: 2 }, server, { payloadKey: 'graph', same: sameGraph }).moved, true)
})

test('a draft whose design is not a plain object does not fit, and reading drops it', () => {
  for (const graph of [null, 'x', 3, [], true]) {
    assert.equal(X.draftFits({ graph, baseVersion: 3 }, { payloadKey: 'graph' }), false, String(graph))
    assert.equal(X.draftFits({ spec: graph, baseVersion: 3 }), false, String(graph))
  }
  const removed = []
  const storage = { getItem: () => JSON.stringify({ graph: [], baseVersion: 3 }), removeItem: (k) => removed.push(k) }
  assert.equal(X.readDraft(storage, 'k', { payloadKey: 'graph', fits: (d) => X.draftFits(d, { payloadKey: 'graph' }) }), null)
  assert.deepEqual(removed, ['k'])
})

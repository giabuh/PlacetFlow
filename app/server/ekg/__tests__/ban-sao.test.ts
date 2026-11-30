// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { NODE_KINDS, EDGE_KINDS } from '../concepts.ts'
import { NODE_TYPES, EDGE_TERMS, PROPS, CONTEXT, publicProps, publicEdgeProps, exportKey, iri, toJsonLd, toNgsiLd } from '../ban-sao.ts'
import type { BanSaoEdge, BanSaoNode, NodeKind } from '../types.ts'
process.env.BFF_CLIENT_SECRET ??= 'test-secret'

test('every node and edge kind has a mapping row, including the spec 4 kinds', () => {
  for (const k of [...NODE_KINDS, 'Policy', 'Clause'] as NodeKind[]) {
    assert.ok(NODE_TYPES[k]?.length, `type ${k}`)
    assert.ok(Array.isArray(PROPS[k]), `props ${k}`)
  }
  for (const k of [...EDGE_KINDS, 'hasClause', 'enforcedBy']) assert.ok(Object.hasOwn(EDGE_TERMS, k), `term ${k}`)
  assert.equal(EDGE_TERMS.sharesContact, null)
})

test('publicProps keeps only the allow-list', () => {
  const dirty = { username: 'nv.mkt', id: '7', taxCodes: ['1'], bankAccount: '9', submitter: 's', vendor: 'v', vendorName: 'vn', reasons: ['r'], reason: 'r' }
  for (const k of NODE_KINDS) assert.deepEqual(publicProps(k, dirty), k === 'Step' ? { id: '7' } : {}, k) // Step.id is the step id, allowed
  assert.deepEqual(publicProps('Person', { ...dirty, unit: 'mkt', position: 'Trưởng phòng' }), { unit: 'mkt', position: 'Trưởng phòng' })
  assert.deepEqual(publicEdgeProps('sameAs', { via: 'mst', confidence: 1, note: 'x' }), { via: 'mst', confidence: 1 })
  assert.deepEqual(publicEdgeProps('hasRole', { a: 1 }), {})
})

const nodes: BanSaoNode[] = [
  { key: 'Person:kc:nv.mkt', kind: 'Person', label: 'Nguyễn Văn A', props: { username: 'nv.mkt', id: '12', unit: 'mkt', position: 'NV' }, source: { kind: 'keycloak', ref: 'kc:nv.mkt' }, tu: '2026-01-01T00:00:00Z' },
  { key: 'Person:cb:12', kind: 'Person', label: 'Trần B', props: {}, source: { kind: 'view', ref: 'v_nhan_su' }, tu: '2026-01-01T00:00:00Z' },
  { key: 'Unit:mkt', kind: 'Unit', label: 'Phòng Marketing', props: { code: 'mkt' }, source: { kind: 'view' }, tu: '2026-01-01T00:00:00Z' },
  { key: 'Unit:kt', kind: 'Unit', label: 'Kế toán', props: { code: 'kt' }, source: { kind: 'view' }, tu: '2026-01-01T00:00:00Z' },
  { key: 'Clause:quy-che-chi-tieu:Điều 4', kind: 'Clause', label: 'Điều 4', props: { ref: 'Điều 4' }, source: { kind: 'derived' }, tu: '2026-01-01T00:00:00Z' },
]
const edges: Array<BanSaoEdge & { tu: string }> = [
  { src: 'Person:kc:nv.mkt', dst: 'Unit:mkt', kind: 'memberOf', props: { position: 'NV' }, tu: '' },
  { src: 'Person:kc:nv.mkt', dst: 'Unit:kt', kind: 'memberOf', props: {}, tu: '' },
  { src: 'Person:kc:nv.mkt', dst: 'Person:cb:12', kind: 'sameAs', props: { via: 'email', confidence: 1 }, tu: '' },
  { src: 'Person:kc:nv.mkt', dst: 'Person:cb:12', kind: 'sharesContact', props: {}, tu: '' },
  { src: 'Person:kc:nv.mkt', dst: 'Unit:gone', kind: 'memberOf', props: {}, tu: '' },
  { src: 'Clause:quy-che-chi-tieu:Điều 4', dst: 'Unit:mkt', kind: 'enforcedBy', props: { rows: 3 }, tu: '' },
]
const args = { nodes, edges, ngay: null, at: '2026-11-07T00:00:00Z', limited: false }

test('export never contains a Person key or username; ids are pseudonymous and consistent', () => {
  const text = JSON.stringify(toJsonLd(args)) + JSON.stringify(toNgsiLd({ nodes, edges }))
  for (const s of ['Person:kc', 'Person:cb', 'nv.mkt', 'kc:nv']) assert.ok(!text.includes(s), s)
  assert.match(exportKey('Person:kc:nv.mkt'), /^Person:[0-9a-f]{16}$/)
  assert.equal(exportKey('Unit:mkt'), 'Unit:mkt')
  const doc = toJsonLd(args)
  const p = doc['@graph'].find((o) => o['@id'] === iri('Person:kc:nv.mkt'))!
  assert.ok((p['org:memberOf'] as Array<{ '@id': string }>).some((x) => x['@id'] === iri('Unit:mkt')))
  assert.ok(!text.includes('sharesContact'))
  assert.equal((p['owl:sameAs'] as unknown[]).length, 1)
})

test('JSON-LD: iri encoding, dangling edge dropped, membership object', () => {
  assert.equal(iri('Clause:quy-che-chi-tieu:Điều 4'), 'urn:placetflow:Clause:quy-che-chi-tieu:%C4%90i%E1%BB%81u%204')
  const doc = toJsonLd(args)
  assert.equal(doc['@context'].org, CONTEXT.org)
  assert.equal(doc['placetflow:limited'], false)
  const p = doc['@graph'].find((o) => o['@id'] === iri('Person:kc:nv.mkt'))!
  assert.equal((p['org:memberOf'] as unknown[]).length, 2)
  assert.ok(!JSON.stringify(doc).includes('Unit:gone'))
  const m = doc['@graph'].filter((o) => o['@type'] === 'org:Membership')
  assert.equal(m.length, 1)
  assert.equal(m[0]['placetflow:position'], 'NV')
  assert.equal(p['placetflow:sourceKind'], 'keycloak')
  assert.ok(!JSON.stringify(doc).includes('v_nhan_su'))
})

test('NGSI-LD: single relationship without datasetId, several with distinct ones, core context first', () => {
  const ents = toNgsiLd({ nodes, edges })
  assert.equal(ents.length, nodes.length)
  for (const e of ents) {
    assert.ok((e.id as string).startsWith('urn:ngsi-ld:') && e.type)
    assert.equal((e['@context'] as unknown[])[0], 'https://uri.etsi.org/ngsi-ld/v1/ngsi-ld-core-context.jsonld')
  }
  const p = ents.find((e) => e.id === `urn:ngsi-ld:${exportKey('Person:kc:nv.mkt')}`)!
  assert.equal((p.memberOf as unknown[]).length, 2)
  assert.equal(new Set((p.memberOf as Array<{ datasetId?: string }>).map((r) => r.datasetId)).size, 2)
  assert.equal((p.sameAs as { type: string }).type, 'Relationship')
  assert.ok(!('datasetId' in (p.sameAs as object)))
  assert.deepEqual((p.sameAs as { via: unknown }).via, { type: 'Property', value: 'email' })
  assert.ok(!('sharesContact' in p))
  assert.equal((p['@context'] as [string, Record<string, string>])[1].memberOf, `${CONTEXT.org}memberOf`)
})

test('null props are left out of both formats', () => {
  const req: BanSaoNode = { key: 'Request:pi:1', kind: 'Request', label: 'R', props: { amount: 5, decidedAt: null, category: undefined }, source: { kind: 'flowable' }, tu: 't' }
  const node = JSON.stringify(toJsonLd({ nodes: [req], edges: [] })['@graph'][0])
  assert.ok(node.includes('placetflow:amount') && !node.includes('decidedAt') && !node.includes('category'))
  const [e] = toNgsiLd({ nodes: [req], edges: [] })
  assert.deepEqual(e.amount, { type: 'Property', value: 5 })
  assert.ok(!('decidedAt' in e) && !JSON.stringify(e).includes('null'))
})

test('JSON-LD follows W3C JSON-LD 1.1: explicit @version, named graph @id/@type, and XSD temporal types', () => {
  const doc = toJsonLd({
    nodes: [
      { key: 'Request:pi:1', kind: 'Request', label: 'Mua máy in', props: { amount: 25000000, submittedAt: '2026-11-20', decidedAt: '2026-11-20' }, source: { kind: 'flowable' }, tu: '2026-11-20T11:21:27Z' },
      { key: 'Decision:pi:1:0', kind: 'Decision', label: 'Duyệt', props: { decision: 'duyet', at: '2026-11-20', step: 'TP duyệt' }, source: { kind: 'flowable' }, tu: '2026-11-20T11:16:50Z' },
    ],
    edges: [{ src: 'Decision:pi:1:0', dst: 'Request:pi:1', kind: 'on', props: {}, tu: '' } as BanSaoEdge],
    ngay: '2026-11-24', at: '2026-11-24T06:00:00.000Z', limited: false,
  })
  assert.equal(doc['@context']['@version'], 1.1)
  assert.equal(doc['@id'], 'urn:placetflow:Snapshot:2026-11-24:2026-11-24T06:00:00.000Z')
  assert.deepEqual(doc['@type'], ['dcat:Dataset', 'prov:Entity'])
  assert.deepEqual(doc['@context']['dct:created'], { '@type': 'xsd:dateTime' })
  assert.deepEqual(doc['@context']['prov:generatedAtTime'], { '@type': 'xsd:dateTime' })
  for (const p of ['asOf', 'submittedAt', 'decidedAt', 'at', 'issuedAt', 'purchasedAt', 'expiresAt']) {
    assert.deepEqual(doc['@context'][`placetflow:${p}`], { '@type': 'xsd:date' }, p)
  }
  const current = toJsonLd({ nodes: [], edges: [], ngay: null, at: '2026-11-24T06:00:00.000Z', limited: false })
  assert.equal(current['@id'], 'urn:placetflow:Snapshot:current:2026-11-24T06:00:00.000Z')
  for (const o of [doc, ...doc['@graph']]) {
    assert.match(o['@id'] as string, /^urn:placetflow:[^\s<>"{}|\\^`]+$/)
  }
})

test('usernames, vendor accounts and key-valued labels never leave', () => {
  const ns: BanSaoNode[] = [
    { key: 'Person:kc:qt.quytrinh', kind: 'Person', label: 'qt.quytrinh', props: { username: 'qt.quytrinh' }, source: { kind: 'keycloak' }, tu: 't' },
    { key: 'Vendor:stk:0123456789', kind: 'Vendor', label: 'Vendor:stk:0123456789', props: {}, source: { kind: 'view' }, tu: 't' },
    { key: 'Unit:mkt', kind: 'Unit', label: 'Unit:mkt', props: {}, source: { kind: 'view' }, tu: 't' },
  ]
  const es: Array<BanSaoEdge & { tu: string }> = [
    { src: 'Vendor:stk:0123456789', dst: 'Unit:mkt', kind: 'pays', props: {}, tu: '' },
    { src: 'Unit:mkt', dst: 'Vendor:stk:0123456789', kind: 'pays', props: {}, tu: '' },
    { src: 'Person:kc:qt.quytrinh', dst: 'Unit:mkt', kind: 'memberOf', props: { position: 'x' }, tu: '' },
    { src: 'Person:kc:qt.quytrinh', dst: 'Vendor:stk:0123456789', kind: 'pays', props: {}, tu: '' },
    { src: 'Person:kc:qt.quytrinh', dst: 'Vendor:stk:0123456789', kind: 'pays', props: {}, tu: '' },
  ]
  const text = JSON.stringify(toJsonLd({ nodes: ns, edges: es })) + JSON.stringify(toNgsiLd({ nodes: ns, edges: es }))
  for (const s of ['qt.quytrinh', '0123456789', 'Person:kc']) assert.ok(!text.includes(s), s)
  assert.match(exportKey('Vendor:stk:0123456789'), /^Vendor:[0-9a-f]{16}$/)
  const v = toJsonLd({ nodes: ns, edges: [] })['@graph'].find((o) => o['@id'] === iri('Vendor:stk:0123456789'))!
  assert.equal(v['rdfs:label'], exportKey('Vendor:stk:0123456789'))
})

test('expanded NGSI types are pairwise distinct', () => {
  const ents = toNgsiLd({ nodes: (Object.keys(NODE_TYPES) as NodeKind[]).map((kind) => ({ key: `${kind}:x`, kind, label: 'l', props: {}, source: {}, tu: 't' })), edges: [] })
  const types = ents.map((e) => (e['@context'] as [string, Record<string, string>])[1][e.type as string])
  assert.equal(new Set(types).size, types.length)
  assert.equal((ents.find((e) => e.type === 'Process')!['@context'] as [string, Record<string, string>])[1].Process, 'urn:placetflow:ns:Process')
})

test('a Person labelled with the key tail does not leak it', () => {
  const n: BanSaoNode[] = [{ key: 'Person:kc:nv.abc', kind: 'Person', label: 'nv.abc', props: {}, source: { kind: 'keycloak' }, tu: 't' }]
  const text = JSON.stringify(toJsonLd({ nodes: n, edges: [] })) + JSON.stringify(toNgsiLd({ nodes: n, edges: [] }))
  assert.ok(!text.includes('nv.abc'))
})

test('Record keys and the id in their label are pseudonymous', () => {
  const ns: BanSaoNode[] = [
    { key: 'Record:ns_ncc:0123456789', kind: 'Record', label: 'Nhà cung cấp: 0123456789', props: {}, source: { kind: null }, tu: 't' },
    { key: 'Unit:mkt', kind: 'Unit', label: 'Mkt', props: {}, source: { kind: 'view' } },
  ]
  const es: Array<BanSaoEdge & { tu: string }> = [{ src: 'Record:ns_ncc:0123456789', dst: 'Unit:mkt', kind: 'ownedBy', props: {}, tu: '' }]
  const ld = toJsonLd({ nodes: ns, edges: es })
  const ng = toNgsiLd({ nodes: ns, edges: es })
  const text = JSON.stringify(ld) + JSON.stringify(ng)
  assert.ok(!text.includes('0123456789'))
  const hex = exportKey('Record:ns_ncc:0123456789').slice(7)
  assert.match(hex, /^[0-9a-f]{16}$/)
  const r = ld['@graph'].find((o) => o['@id'] === iri('Record:ns_ncc:0123456789'))!
  assert.equal(r['rdfs:label'], `Nhà cung cấp: ${hex}`)
  assert.ok(!('placetflow:sourceKind' in r))
  assert.equal(r['prov:ownedBy'], undefined)
  assert.ok((r['prov:wasAttributedTo'] as Array<{ '@id': string }>).some((x) => x['@id'] === iri('Unit:mkt')))
  assert.ok(!('validFrom' in ng.find((e) => e.type === 'Unit')!))
  assert.ok(!('prov:generatedAtTime' in ld['@graph'].find((o) => o['@id'] === iri('Unit:mkt'))!), 'no time, no key')
})

test('exportKey is keyed: not the plain sha256 prefix, stable, and needs the secret', () => {
  const keep = process.env.BFF_CLIENT_SECRET
  try {
    const plain = `Vendor:${createHash('sha256').update('Vendor:stk:1').digest('hex').slice(0, 16)}`
    const mine = exportKey('Vendor:stk:1')
    assert.notEqual(mine, plain)
    assert.equal(mine, exportKey('Vendor:stk:1'))
    process.env.BFF_CLIENT_SECRET = 'other'
    assert.notEqual(exportKey('Vendor:stk:1'), mine)
    delete process.env.BFF_CLIENT_SECRET
    assert.throws(() => exportKey('Vendor:stk:1'))
    assert.equal(exportKey('Unit:mkt'), 'Unit:mkt')
  } finally { process.env.BFF_CLIENT_SECRET = keep }
})

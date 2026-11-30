// SPDX-License-Identifier: Apache-2.0
// The file viewer reads back what the server exports (both shapes), and says plainly what is wrong with a bad file.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { BanSaoEdge, BanSaoNode } from '../../../../../server/ekg/types.ts'
import { toJsonLd, toNgsiLd } from '../../../../../server/ekg/ban-sao.ts'
import { readLinkedData, neighbourhood, filterItems, termHint, detect } from '../xem-tep.ts'

const nodes: BanSaoNode[] = [
  { key: 'Organization:co', kind: 'Organization', label: 'Công ty mẫu', props: {} },
  { key: 'Unit:mkt', kind: 'Unit', label: 'Phòng Marketing', props: { code: 'mkt' } },
  { key: 'Budget:mkt:2026', kind: 'Budget', label: 'Ngân sách Marketing 2026', props: { unit: 'mkt', year: 2026, limit: 900000000 } },
  { key: 'Request:pi:1', kind: 'Request', label: 'Mua bản quyền phần mềm', props: { amount: 45000000, status: 'approved' }, tu: '2026-11-15T08:00:00Z' },
]
const edges: BanSaoEdge[] = [
  { src: 'Unit:mkt', dst: 'Organization:co', kind: 'subOrganizationOf' },
  { src: 'Budget:mkt:2026', dst: 'Unit:mkt', kind: 'ofUnit' },
  { src: 'Request:pi:1', dst: 'Budget:mkt:2026', kind: 'chargedTo' },
]

test('a JSON-LD export reads back: items, links both ways, standard vocabularies, every check passes', () => {
  const v = readLinkedData(JSON.stringify(toJsonLd({ nodes, edges, ngay: null, at: '2026-11-17T00:00:00Z', limited: false })))
  assert.equal(v.format, 'JSON-LD')
  assert.equal(v.items.length, 4)
  assert.equal(v.links, 3)
  assert.ok(v.checks.every((c) => c.ok), JSON.stringify(v.checks))
  const req = v.byId.get('urn:placetflow:Request:pi:1')!
  assert.equal(req.kind, 'Request')
  assert.equal(req.label, 'Mua bản quyền phần mềm')
  assert.deepEqual(req.links, [{ pred: 'placetflow:chargedTo', id: 'urn:placetflow:Budget:mkt:2026' }])
  assert.ok(req.props.some(([k, x]) => k === 'placetflow:amount' && x === '45000000'))
  assert.deepEqual(v.incoming.get('urn:placetflow:Budget:mkt:2026'), [{ pred: 'placetflow:chargedTo', id: 'urn:placetflow:Request:pi:1' }])
  assert.ok(v.vocabs.some((x) => x.prefix === 'org' && x.name === 'W3C Organization (ORG)'))
  assert.ok(v.vocabs.some((x) => x.prefix === 'prov' && x.url))
  assert.equal(v.meta['dct:created'], '2026-11-17T00:00:00Z')
  assert.equal(termHint('org:subOrganizationOf', v.prefixes), 'trực thuộc')
  assert.equal(termHint('placetflow:amount', v.prefixes), '')
})

test('an NGSI-LD export reads into the same shape', () => {
  const v = readLinkedData(JSON.stringify(toNgsiLd({ nodes, edges })))
  assert.equal(v.format, 'NGSI-LD')
  assert.equal(v.items.length, 4)
  assert.ok(v.checks.filter((c) => !c.info).every((c) => c.ok), JSON.stringify(v.checks))
  assert.ok(v.checks.some((c) => c.info && c.text.includes('ngsi-ld-core-context')))
  const req = v.byId.get('urn:ngsi-ld:Request:pi:1')!
  assert.deepEqual(req.links, [{ pred: 'chargedTo', id: 'urn:ngsi-ld:Budget:mkt:2026' }])
  assert.ok(v.vocabs.some((x) => x.name === 'ETSI NGSI-LD'))
})

test('the neighbourhood draws the item and its direct links only; search ignores accents', () => {
  const v = readLinkedData(JSON.stringify(toJsonLd({ nodes, edges, at: 'x' })))
  const nb = neighbourhood(v, 'urn:placetflow:Budget:mkt:2026')
  assert.deepEqual(nb.nodes.map((n) => n.kind).sort(), ['Budget', 'Request', 'Unit'])
  assert.deepEqual(nb.edges.map((e) => e.kind).sort(), ['chargedTo', 'ofUnit'])
  assert.equal(neighbourhood(v, 'urn:none').nodes.length, 0)
  assert.equal(filterItems(v.items, 'ngan sach')[0].kind, 'Budget')
  assert.equal(filterItems(v.items, '', 'Unit').length, 1)
})

test('a bad file is named plainly: not JSON, not linked data, broken links, missing ids, undeclared prefixes', () => {
  assert.throws(() => readLinkedData('{oops'), /không phải JSON hợp lệ/)
  assert.throws(() => readLinkedData('{"a": 1}'), /Không nhận ra dạng/)
  assert.equal(detect([{ id: 'urn:x', type: 'T' }]), 'ngsi')
  const v = readLinkedData(JSON.stringify({ '@context': { ex: 'http://example.org/' }, '@graph': [
    { '@id': 'ex:a', '@type': 'ex:T', 'ex:to': { '@id': 'ex:gone' }, 'zz:x': 1 },
    { '@type': 'ex:T' },
    { '@id': 'ex:a' },
  ] }))
  const failed = v.checks.filter((c) => !c.ok).map((c) => c.text)
  assert.ok(failed.some((t) => t.includes('1 liên kết trỏ tới mục không có')), failed as unknown as string)
  assert.ok(failed.some((t) => t.includes('1 mục không có định danh')), failed as unknown as string)
  assert.ok(failed.some((t) => t.includes('1 định danh bị trùng')), failed as unknown as string)
  assert.ok(failed.some((t) => t.includes('zz')), failed as unknown as string)
})

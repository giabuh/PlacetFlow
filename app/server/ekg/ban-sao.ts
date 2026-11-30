// SPDX-License-Identifier: Apache-2.0
// Digital twin export (spec 10, C2): one mapping table drives JSON-LD and NGSI-LD, and an allow-list keeps private props out.
// Pure: no IO.
import { createHmac } from 'node:crypto'
import type { BanSaoEdge, BanSaoJsonLdDoc, BanSaoNode, EdgeKind, NodeKind } from './types.ts'

export const NODE_TYPES: Record<NodeKind, string[]> = {
  Organization: ['org:FormalOrganization'], Unit: ['org:OrganizationalUnit'], Person: ['foaf:Person', 'prov:Agent'],
  Role: ['org:Role'], Process: ['prov:Plan', 'placetflow:Process'], Step: ['prov:Plan', 'placetflow:Step'], Rule: ['prov:Plan', 'placetflow:Rule'],
  DataSource: ['dcat:Dataset', 'prov:Entity'], Request: ['prov:Entity', 'placetflow:Request'], Decision: ['prov:Activity', 'placetflow:Decision'],
  Document: ['prov:Entity', 'placetflow:Document'], Budget: ['prov:Entity', 'placetflow:Budget'], Vendor: ['org:Organization', 'placetflow:Vendor'],
  Category: ['skos:Concept'], Record: ['prov:Entity', 'placetflow:Record'], Policy: ['prov:Plan', 'placetflow:Policy'], Clause: ['prov:Plan', 'placetflow:Clause'],
}
// null = never exported.
export const EDGE_TERMS: Record<EdgeKind, string | null> = {
  memberOf: 'org:memberOf', subOrganizationOf: 'org:subOrganizationOf', hasRole: 'placetflow:hasRole', hasStep: 'dct:hasPart',
  reviewedBy: 'placetflow:reviewedBy', usesRule: 'dct:requires', readsSource: 'prov:used', ofProcess: 'dct:conformsTo',
  submittedBy: 'prov:wasAttributedTo', chargedTo: 'placetflow:chargedTo', pays: 'placetflow:pays', inCategory: 'dct:subject', atStep: 'placetflow:atStep',
  on: 'prov:used', by: 'prov:wasAssociatedWith', issuedFor: 'prov:wasDerivedFrom', ofUnit: 'placetflow:ofUnit', fromSource: 'prov:wasDerivedFrom',
  ownedBy: 'prov:wasAttributedTo', sameAs: 'owl:sameAs', sharesContact: null, suppliedBy: 'placetflow:suppliedBy',
  hasClause: 'dct:hasPart', enforcedBy: 'placetflow:enforcedBy',
}
export const PROPS: Record<NodeKind, string[]> = {
  Organization: [], Unit: ['code'], Person: ['unit', 'position'], Role: ['code'], Process: ['key', 'version', 'expense'],
  Step: ['process', 'id', 'review'], Rule: ['key'], DataSource: ['view', 'department'],
  Request: ['amount', 'unit', 'year', 'process', 'category', 'submittedAt', 'status', 'sentBack', 'decidedAt', 'title'],
  Decision: ['decision', 'at', 'step'], Document: ['issuedAt', 'revoked', 'template'], Budget: ['unit', 'year', 'limit', 'headThreshold'],
  Vendor: [], Category: ['code'], Record: ['view', 'name', 'purchasedAt', 'expiresAt'], Policy: ['ma', 'version'],
  Clause: ['policy', 'ref', 'title', 'version'],
}
export const EDGE_PROPS: Record<string, string[]> = { memberOf: ['position'], sameAs: ['via', 'confidence'], enforcedBy: ['rows'] }
const DATE_PROPS = ['asOf', 'submittedAt', 'decidedAt', 'at', 'issuedAt', 'purchasedAt', 'expiresAt']
export const CONTEXT: Record<string, unknown> & { placetflow: string } = {
  '@version': 1.1,
  org: 'http://www.w3.org/ns/org#', prov: 'http://www.w3.org/ns/prov#', foaf: 'http://xmlns.com/foaf/0.1/',
  dct: 'http://purl.org/dc/terms/', dcat: 'http://www.w3.org/ns/dcat#', skos: 'http://www.w3.org/2004/02/skos/core#',
  owl: 'http://www.w3.org/2002/07/owl#', rdfs: 'http://www.w3.org/2000/01/rdf-schema#', xsd: 'http://www.w3.org/2001/XMLSchema#',
  placetflow: 'urn:placetflow:ns:',
  'dct:created': { '@type': 'xsd:dateTime' }, 'prov:generatedAtTime': { '@type': 'xsd:dateTime' },
  ...Object.fromEntries(DATE_PROPS.map((p) => [`placetflow:${p}`, { '@type': 'xsd:date' }])),
}
const NGSI_CORE = 'https://uri.etsi.org/ngsi-ld/v1/ngsi-ld-core-context.jsonld'

const pick = (allowed: string[] | undefined, props: Record<string, unknown> | null | undefined): Record<string, unknown> =>
  Object.fromEntries((allowed ?? []).filter((k) => props && props[k] != null).map((k) => [k, props![k]]))
export const publicProps = (kind: string, props: Record<string, unknown> | null | undefined): Record<string, unknown> => pick(PROPS[kind as NodeKind], props)
export const publicEdgeProps = (kind: string, props: Record<string, unknown> | null | undefined): Record<string, unknown> => pick(EDGE_PROPS[kind], props)

// Keyed with the BFF's own client secret (compose refuses to start without it): the inputs are low-entropy, so a plain hash can be brute-forced.
export const exportKey = (key: unknown): string => {
  const k = String(key)
  if (!/^(Person|Vendor|Record):/.test(k)) return k
  const secret = process.env.BFF_CLIENT_SECRET
  if (!secret) throw new Error('BFF_CLIENT_SECRET is not set')
  return `${k.slice(0, k.indexOf(':'))}:${createHmac('sha256', `ban-sao:${secret}`).update(k).digest('hex').slice(0, 16)}`
}
// A label that is the node key, or a Person's username (resolve.ts falls back to both), would leak what the key hides.
const labelOf = (n: BanSaoNode): string => {
  const id = n.kind === 'Record' ? n.key.split(':').slice(2).join(':') : ''
  if (id && n.label.endsWith(`: ${id}`)) return `${n.label.slice(0, -id.length)}${exportKey(n.key).slice(7)}`
  return plainLabel(n)
}
const plainLabel = (n: BanSaoNode): string => (n.label === n.key || (n.kind === 'Person' && (n.label === n.props?.username || n.label === n.key.replace(/^Person:(kc|cb):/, ''))) ? exportKey(n.key) : n.label)
const tail = (key: string): string => exportKey(key).split(':').map(encodeURIComponent).join(':')
export const iri = (key: string): string => `urn:placetflow:${tail(key)}`
const expand = (term: string): string => {
  const [p, n] = term.split(':')
  return `${CONTEXT[p] as string}${n}`
}

// Edges of a kind with a term, whose two ends are exported; sorted so the output is stable.
function usable(nodes: BanSaoNode[], edges: BanSaoEdge[] | null | undefined): BanSaoEdge[] {
  const keys = new Set(nodes.map((n) => n.key))
  return (edges ?? []).filter((e) => EDGE_TERMS[e.kind] && keys.has(e.src) && keys.has(e.dst))
    .sort((a, b) => (a.dst < b.dst ? -1 : a.dst > b.dst ? 1 : 0))
}
const byKey = (nodes: BanSaoNode[]): BanSaoNode[] => [...nodes].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))

export function toJsonLd({ nodes, edges, ngay, at, limited }: {
  nodes: BanSaoNode[]
  edges?: BanSaoEdge[] | null
  ngay?: string | null
  at?: string
  limited?: boolean
}): BanSaoJsonLdDoc {
  const sorted = byKey(nodes)
  const out: Array<Record<string, unknown>> = sorted.map((n) => ({
    '@id': iri(n.key), '@type': NODE_TYPES[n.kind] ?? [], 'rdfs:label': labelOf(n), ...(n.tu ? { 'prov:generatedAtTime': n.tu } : {}),
    ...(n.source?.kind == null ? {} : { 'placetflow:sourceKind': n.source.kind }),
    ...Object.fromEntries(Object.entries(publicProps(n.kind, n.props)).map(([k, v]) => [`placetflow:${k}`, v])),
  }))
  const at$ = new Map(out.map((o, i) => [sorted[i].key, o as Record<string, Array<{ '@id': string }>>]))
  const members: Array<Record<string, unknown>> = []
  for (const e of usable(nodes, edges)) {
    const o = at$.get(e.src)!
    const t = EDGE_TERMS[e.kind]!
    ;(o[t] ??= []).push({ '@id': iri(e.dst) })
    const position = publicEdgeProps(e.kind, e.props).position
    if (e.kind === 'memberOf' && position !== undefined && position !== null && position !== '') {
      members.push({
        '@id': iri(`Membership:${exportKey(e.src)}:${exportKey(e.dst)}`), '@type': 'org:Membership',
        'org:member': { '@id': iri(e.src) }, 'org:organization': { '@id': iri(e.dst) }, 'placetflow:position': position,
      })
    }
  }
  for (const o of out) for (const v of Object.values(o)) if (Array.isArray(v) && (v[0] as { '@id'?: string } | undefined)?.['@id']) (v as Array<{ '@id': string }>).sort((a, b) => (a['@id'] < b['@id'] ? -1 : a['@id'] > b['@id'] ? 1 : 0))
  const snapshotId = iri(`Snapshot:${ngay ?? 'current'}${at ? `:${at}` : ''}`)
  return {
    '@context': CONTEXT, '@id': snapshotId, '@type': ['dcat:Dataset', 'prov:Entity'],
    'dct:created': at, 'placetflow:asOf': ngay ?? null, 'placetflow:limited': Boolean(limited), '@graph': [...out, ...members],
  }
}

// What an NGSI-LD context maps each name to; attribute names that would clash with NGSI's own (name, validFrom) are skipped.
const RESERVED = new Set(['id', 'type', 'name', 'validFrom', 'location', '@context'])
const NGSI_TERMS: Record<string, string> = (() => {
  const m: Record<string, string> = { name: expand('rdfs:label') }
  for (const [k, types] of Object.entries(NODE_TYPES)) m[k] = expand(types.find((t) => t.startsWith('placetflow:')) ?? types[0])
  for (const [k, list] of Object.entries(PROPS)) for (const p of list) if (!RESERVED.has(p)) m[p] = `${CONTEXT.placetflow}${p}`
  for (const [k, p] of Object.entries(EDGE_PROPS)) for (const x of p) m[x] ??= `${CONTEXT.placetflow}${x}`
  for (const [k, t] of Object.entries(EDGE_TERMS)) if (t) m[k] = expand(t)
  return m
})()

export function toNgsiLd({ nodes, edges }: {
  nodes: BanSaoNode[]
  edges?: BanSaoEdge[] | null
}): Array<Record<string, unknown>> {
  const ents = new Map<string, Record<string, unknown>>(byKey(nodes).map((n) => [n.key, {
    id: `urn:ngsi-ld:${tail(n.key)}`, type: n.kind, '@context': [NGSI_CORE, NGSI_TERMS],
    name: { type: 'Property', value: labelOf(n) },
    ...(n.tu ? { validFrom: { type: 'Property', value: { '@type': 'DateTime', '@value': n.tu } } } : {}),
    ...Object.fromEntries(Object.entries(publicProps(n.kind, n.props)).filter(([k]) => !RESERVED.has(k)).map(([k, v]) => [k, { type: 'Property', value: v }])),
  }]))
  const groups = new Map<string, BanSaoEdge[]>()
  for (const e of usable(nodes, edges)) {
    const id = `${e.src}\u0000${e.kind}`
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id)!.push(e)
  }
  for (const list of groups.values()) {
    const rels = list.map((e) => ({
      type: 'Relationship', object: `urn:ngsi-ld:${tail(e.dst)}`,
      ...(list.length > 1 ? { datasetId: `urn:ngsi-ld:Dataset:${e.kind}:${tail(e.dst)}` } : {}),
      ...Object.fromEntries(Object.entries(publicEdgeProps(e.kind, e.props)).map(([k, v]) => [k, { type: 'Property', value: v }])),
    }))
    ents.get(list[0].src)![list[0].kind] = rels.length > 1 ? rels : rels[0]
  }
  return [...ents.values()]
}

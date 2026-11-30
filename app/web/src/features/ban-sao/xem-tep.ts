// SPDX-License-Identifier: Apache-2.0
// The linked-data file viewer (#/xem-tep): reads a JSON-LD or NGSI-LD file in the browser into one shape of items and
// links, and checks what a reader of an open-standard file would check. Pure: no IO, no Vue.
// shortcut: compact JSON-LD as PlacetFlow exports it (@context + @graph, prefixed terms) is read as written, with no
// JSON-LD expansion and no remote @context fetched; add a JSON-LD processor if files from other tools need it.

export type LinkedDataLink = { pred: string; id: string }
export type LinkedDataItem = {
  id: string
  types: string[]
  kind: string
  label: string
  props: Array<[string, string]>
  links: LinkedDataLink[]
  raw: Record<string, unknown>
  hasContext?: boolean
}
export type LinkedDataCheck = { ok: boolean; text: string; info?: boolean }
export type LinkedDataVocab = { prefix: string; iri: string; name: string; url: string; count: number }
export type LinkedDataView = {
  format: 'JSON-LD' | 'NGSI-LD'
  items: LinkedDataItem[]
  byId: Map<string, LinkedDataItem>
  incoming: Map<string, LinkedDataLink[]>
  kinds: Array<{ kind: string; count: number }>
  vocabs: LinkedDataVocab[]
  checks: LinkedDataCheck[]
  meta: Record<string, string>
  prefixes: Record<string, string>
  links: number
}

export const MAX_BYTES = 20 * 1024 * 1024

// Vocabularies a reader may know, by namespace IRI: their name and the page that defines them.
export const VOCABS = [
  { ns: 'http://www.w3.org/ns/org#', name: 'W3C Organization (ORG)', url: 'https://www.w3.org/TR/vocab-org/' },
  { ns: 'http://www.w3.org/ns/prov#', name: 'W3C PROV-O', url: 'https://www.w3.org/TR/prov-o/' },
  { ns: 'http://xmlns.com/foaf/0.1/', name: 'FOAF', url: 'http://xmlns.com/foaf/spec/' },
  { ns: 'http://purl.org/dc/terms/', name: 'Dublin Core Terms', url: 'https://www.dublincore.org/specifications/dublin-core/dcmi-terms/' },
  { ns: 'http://www.w3.org/ns/dcat#', name: 'W3C DCAT', url: 'https://www.w3.org/TR/vocab-dcat-3/' },
  { ns: 'http://www.w3.org/2004/02/skos/core#', name: 'W3C SKOS', url: 'https://www.w3.org/TR/skos-reference/' },
  { ns: 'http://www.w3.org/2002/07/owl#', name: 'W3C OWL', url: 'https://www.w3.org/TR/owl2-overview/' },
  { ns: 'http://www.w3.org/2000/01/rdf-schema#', name: 'RDF Schema', url: 'https://www.w3.org/TR/rdf-schema/' },
  { ns: 'http://www.w3.org/2001/XMLSchema#', name: 'XML Schema (kiểu dữ liệu)', url: 'https://www.w3.org/TR/xmlschema11-2/' },
  { ns: 'https://schema.org/', name: 'schema.org', url: 'https://schema.org/' },
  { ns: 'https://uri.etsi.org/ngsi-ld/', name: 'ETSI NGSI-LD', url: 'https://www.etsi.org/committee/cim' },
]
const vocabOf = (iri: unknown) => VOCABS.find((v) => String(iri).startsWith(v.ns)) ?? null

// What a standard term means, in plain Vietnamese, for a reader who does not know the vocabulary.
export const TERM_HINTS: Record<string, string> = {
  'org:FormalOrganization': 'tổ chức chính thức', 'org:OrganizationalUnit': 'đơn vị trong tổ chức', 'org:Organization': 'tổ chức',
  'org:Role': 'vai trò', 'org:Membership': 'tư cách thành viên', 'org:memberOf': 'thành viên của', 'org:subOrganizationOf': 'trực thuộc',
  'org:member': 'thành viên', 'org:organization': 'tổ chức',
  'foaf:Person': 'con người', 'prov:Agent': 'tác nhân chịu trách nhiệm', 'prov:Entity': 'thực thể dữ liệu', 'prov:Activity': 'hoạt động',
  'prov:Plan': 'kế hoạch, quy trình', 'prov:used': 'đã dùng', 'prov:wasAssociatedWith': 'do ai làm', 'prov:wasAttributedTo': 'do ai tạo',
  'prov:wasDerivedFrom': 'lấy từ', 'prov:generatedAtTime': 'được tạo lúc',
  'dcat:Dataset': 'bộ dữ liệu', 'skos:Concept': 'khái niệm trong danh mục', 'dct:hasPart': 'gồm', 'dct:requires': 'cần có',
  'dct:conformsTo': 'tuân theo', 'dct:subject': 'chủ đề', 'dct:created': 'tạo lúc', 'owl:sameAs': 'là cùng',
  'rdfs:label': 'tên hiển thị',
}

const list = (v: unknown): unknown[] => (v == null ? [] : Array.isArray(v) ? v : [v])
const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
// 'placetflow:Vendor' → 'Vendor', 'http://x/y#Z' → 'Z': the short kind a list and a drawing show.
export const localName = (term: unknown): string => String(term).split(/[#/:]/).filter(Boolean).at(-1) ?? String(term)
// Kinds the export writes with a standard type only (server/ekg/ban-sao.ts NODE_TYPES), so the page names them as Toàn cảnh does.
const STD_KIND: Record<string, string> = { 'org:FormalOrganization': 'Organization', 'org:OrganizationalUnit': 'Unit', 'foaf:Person': 'Person', 'org:Role': 'Role', 'dcat:Dataset': 'DataSource', 'skos:Concept': 'Category' }
const kindOf = (types: string[]): string => {
  const own = types.find((t) => /^placetflow:/.test(t))
  return own ? localName(own) : STD_KIND[types.find((t) => STD_KIND[t])!] ?? localName(types[0] ?? '?')
}

// The prefixes an inline @context declares (string values only); remote contexts are listed, never fetched.
function contextOf(ctx: unknown): { prefixes: Record<string, string>; remote: string[] } {
  const prefixes: Record<string, string> = {}
  const remote: string[] = []
  for (const c of list(ctx)) {
    if (typeof c === 'string') remote.push(c)
    else if (isObj(c)) for (const [k, v] of Object.entries(c)) if (typeof v === 'string') prefixes[k] = v
  }
  return { prefixes, remote }
}

// A literal as text: JSON-LD {@value}, NGSI-LD {type: Property, value}; anything else as compact JSON.
const literal = (v: unknown): string => {
  if (isObj(v) && '@value' in v) return literal(v['@value'])
  if (isObj(v) || Array.isArray(v)) return JSON.stringify(v)
  return v === null ? '' : String(v)
}

type ParsedSource = {
  format: 'JSON-LD' | 'NGSI-LD'
  prefixes: Record<string, string>
  remote: string[]
  meta: Record<string, string>
  items: LinkedDataItem[]
  hasContext: boolean
}

function fromJsonLd(doc: unknown): ParsedSource {
  const top: Record<string, unknown> = Array.isArray(doc) ? { '@graph': doc } : isObj(doc) && !doc['@graph'] && doc['@id'] ? { ...doc, '@graph': [doc] } : doc as Record<string, unknown>
  const { prefixes, remote } = contextOf(top['@context'])
  const meta = Object.fromEntries(Object.entries(top).filter(([k]) => k !== '@graph' && k !== '@context' && !k.startsWith('@')).map(([k, v]) => [k, literal(v)]))
  const items: LinkedDataItem[] = list(top['@graph']).filter(isObj).map((o) => {
    const types = list(o['@type']).map(String)
    const props: Array<[string, string]> = []
    const links: LinkedDataLink[] = []
    for (const [k, v] of Object.entries(o)) {
      if (k.startsWith('@') || k === 'rdfs:label') continue
      for (const x of list(v)) {
        if (isObj(x) && typeof x['@id'] === 'string' && Object.keys(x).length === 1) links.push({ pred: k, id: x['@id'] })
        else props.push([k, literal(x)])
      }
    }
    const label = literal(list(o['rdfs:label'] ?? o['skos:prefLabel'] ?? o['foaf:name'] ?? o['dct:title'] ?? o.name)[0] ?? '')
    return { id: typeof o['@id'] === 'string' ? o['@id'] : '', types, kind: kindOf(types), label, props, links, raw: o }
  })
  return { format: 'JSON-LD', prefixes, remote, meta, items, hasContext: top['@context'] != null }
}

function fromNgsi(doc: unknown): ParsedSource {
  const ents = list(doc).filter(isObj)
  const prefixes: Record<string, string> = {}
  const remote = new Set<string>()
  const items: LinkedDataItem[] = ents.map((e) => {
    const c = contextOf(e['@context'])
    Object.assign(prefixes, c.prefixes)
    c.remote.forEach((r) => remote.add(r))
    const props: Array<[string, string]> = []
    const links: LinkedDataLink[] = []
    for (const [k, v] of Object.entries(e)) {
      if (k === 'id' || k === 'type' || k === '@context' || k === 'name') continue
      for (const a of list(v)) {
        if (isObj(a) && a.type === 'Relationship') links.push({ pred: k, id: String(a.object) })
        else props.push([k, literal(isObj(a) && 'value' in a ? a.value : a)])
      }
    }
    const types = list(e.type).map(String)
    return { id: typeof e.id === 'string' ? e.id : '', types, kind: localName(types[0] ?? '?'), label: literal((e.name as { value?: unknown } | undefined)?.value ?? ''), props, links, raw: e, hasContext: e['@context'] != null }
  })
  return { format: 'NGSI-LD', prefixes, remote: [...remote], meta: {}, items, hasContext: items.length > 0 && items.every((i) => i.hasContext) }
}

// Which of the two shapes a parsed file is, or null.
export function detect(doc: unknown): 'jsonld' | 'ngsi' | null {
  const first = Array.isArray(doc) ? doc.find(isObj) : doc
  if (!isObj(first)) return null
  if ('@graph' in first || '@id' in first || '@context' in first && !('id' in first)) return 'jsonld'
  if (typeof first.id === 'string' && 'type' in first) return 'ngsi'
  return null
}

// The prefix of a compact term ('org:memberOf' → 'org'); full IRIs, urn: and plain NGSI names have none.
const prefixOf = (term: unknown): string | null => {
  const m = /^([A-Za-z][\w.-]*):(?!\/\/)/.exec(String(term))
  return m && m[1] !== 'urn' && m[1] !== 'http' && m[1] !== 'https' ? m[1] : null
}

// The file read into { format, items, byId, incoming, kinds, vocabs, checks, meta }. Throws an Error with a Vietnamese message.
export function readLinkedData(text: string): LinkedDataView {
  let doc: unknown
  try { doc = JSON.parse(text) } catch (e) { throw new Error(`Tệp không phải JSON hợp lệ (${(e as Error).message}).`) }
  const shape = detect(doc)
  if (!shape) throw new Error('Không nhận ra dạng JSON-LD hay NGSI-LD: không thấy @context, @graph, @id hoặc cặp id/type.')
  const data = shape === 'jsonld' ? fromJsonLd(doc) : fromNgsi(doc)
  const items = data.items
  const byId = new Map<string, LinkedDataItem>()
  const dup = new Set<string>()
  for (const it of items) {
    if (!it.label) it.label = it.id ? localName(it.id) : '(không tên)'
    if (!it.id) continue
    if (byId.has(it.id)) dup.add(it.id)
    else byId.set(it.id, it)
  }
  const incoming = new Map<string, LinkedDataLink[]>()
  let broken = 0
  for (const it of items) {
    for (const l of it.links) {
      if (!byId.has(l.id)) { broken++; continue }
      if (!incoming.has(l.id)) incoming.set(l.id, [])
      incoming.get(l.id)!.push({ pred: l.pred, id: it.id })
    }
  }
  const kindCount = new Map<string, number>()
  for (const it of items) kindCount.set(it.kind, (kindCount.get(it.kind) ?? 0) + 1)
  const kinds = [...kindCount].map(([kind, count]) => ({ kind, count })).sort((a, b) => b.count - a.count || (a.kind < b.kind ? -1 : 1))

  // Vocabularies: by prefix for JSON-LD terms, by the IRI each NGSI name maps to.
  const used = new Map<string, number>()
  const undeclared = new Set<string>()
  const note = (term: string) => {
    const p = prefixOf(term)
    if (data.format === 'JSON-LD') {
      if (!p) return
      if (!data.prefixes[p]) { undeclared.add(p); return }
      used.set(p, (used.get(p) ?? 0) + 1)
    } else if (data.prefixes[term]) {
      const v = vocabOf(data.prefixes[term])
      if (v) used.set(v.ns, (used.get(v.ns) ?? 0) + 1)
    }
  }
  for (const it of items) { it.types.forEach(note); it.props.forEach(([k]) => note(k)); it.links.forEach((l) => note(l.pred)) }
  if (data.format === 'NGSI-LD' && data.remote.some((r) => r.startsWith('https://uri.etsi.org/ngsi-ld/'))) used.set('https://uri.etsi.org/ngsi-ld/', items.length)
  const vocabs = [...used].map(([key, count]) => {
    const iri = data.format === 'JSON-LD' ? data.prefixes[key] : key
    const v = vocabOf(iri)
    return { prefix: data.format === 'JSON-LD' ? key : '', iri, name: v?.name ?? '', url: v?.url ?? '', count }
  }).sort((a, b) => (a.name ? 0 : 1) - (b.name ? 0 : 1) || b.count - a.count)

  const noId = items.filter((i) => !i.id).length
  const checks: LinkedDataCheck[] = [
    { ok: data.hasContext, text: data.format === 'JSON-LD' ? 'Có @context khai báo bộ từ vựng' : 'Mỗi thực thể có @context' },
    { ok: noId === 0, text: noId ? `${noId} mục không có định danh` : 'Mục nào cũng có định danh' },
    { ok: dup.size === 0, text: dup.size ? `${dup.size} định danh bị trùng` : 'Không có định danh trùng' },
    { ok: broken === 0, text: broken ? `${broken} liên kết trỏ tới mục không có trong tệp` : 'Mọi liên kết trỏ tới mục có trong tệp' },
  ]
  if (data.format === 'JSON-LD') checks.push({ ok: undeclared.size === 0, text: undeclared.size ? `Tiền tố chưa khai báo: ${[...undeclared].join(', ')}` : 'Mọi tiền tố đều được khai báo' })
  if (data.remote.length) checks.push({ ok: true, info: true, text: `@context ngoài không được tải: ${data.remote.join(', ')}` })

  const links = items.reduce((n, i) => n + i.links.length, 0)
  return { format: data.format, items, byId, incoming, kinds, vocabs, checks, meta: data.meta, prefixes: data.prefixes, links }
}

// What a term means: the plain hint, else the vocabulary it comes from, else nothing.
export function termHint(term: string, prefixes: Record<string, string> = {}): string {
  if (TERM_HINTS[term]) return TERM_HINTS[term]
  const p = prefixOf(term)
  const v = vocabOf(p ? prefixes[p] ?? '' : prefixes[term] ?? '')
  return v ? v.name : ''
}

// The neighbourhood of one item for the drawing: itself, what it points to and what points to it (at most `max` others).
export function neighbourhood(view: LinkedDataView, id: string, max = 30): { nodes: Array<{ key: string; kind: string; label: string }>; edges: Array<{ src: string; dst: string; kind: string }> } {
  const it = view.byId.get(id)
  if (!it) return { nodes: [], edges: [] }
  const edges: Array<{ src: string; dst: string; kind: string }> = []
  const keys = new Set([id])
  const add = (src: string, dst: string, pred: string) => {
    const other = src === id ? dst : src
    if (!keys.has(other)) { if (keys.size > max) return; keys.add(other) }
    if (!edges.some((e) => e.src === src && e.dst === dst)) edges.push({ src, dst, kind: TERM_HINTS[pred] ?? localName(pred) })
  }
  for (const l of it.links) if (view.byId.has(l.id) && l.id !== id) add(id, l.id, l.pred)
  for (const r of view.incoming.get(id) ?? []) if (r.id !== id) add(r.id, id, r.pred)
  const nodes = [...keys].map((k) => { const n = view.byId.get(k)!; return { key: k, kind: n.kind, label: n.label } })
  return { nodes, edges }
}

// Items matching a search text (label, id or type, accents ignored) and an optional kind.
const fold = (s: unknown): string => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()
export function filterItems(items: LinkedDataItem[], text = '', kind = ''): LinkedDataItem[] {
  const q = fold(text.trim())
  return items.filter((i) => (!kind || i.kind === kind) && (!q || fold(`${i.label} ${i.id} ${i.types.join(' ')}`).includes(q)))
}

// SPDX-License-Identifier: Apache-2.0
// api.ekg_slice (sql/010_ekg_lien_thong.sql) over projected rows, in its order, for the demo guards. `conflicts` are the
// xung-dot items qualityOf returns (the database keeps them in ekg.de_xuat); the enterprise e2e reads the real slice.
import { KEY } from '../../server/ekg/concepts.ts'
import type { DataConflict, GraphEdge, GraphNode, ImpactSlice, ProjectedGraph, QualityItem, SliceVendorRecord } from '../../server/ekg/types.ts'

export type SliceParams = {
  exclude: string
  unit: string
  year: number
  vendorTaxCode?: string | null
  category?: string | null
  process: string
  submitter: string
}

type ConflictQualityItem = Extract<QualityItem, { loai: 'xung-dot' }>

export type SliceOptions = {
  conflicts?: Array<ConflictQualityItem | { doi_tuong: string; noi_dung: DataConflict }>
  syncedAt?: string | null
}

export function sliceOf({ nodes, edges }: Pick<ProjectedGraph, 'nodes' | 'edges'>, p: SliceParams, { conflicts = [], syncedAt = null }: SliceOptions = {}): ImpactSlice & { vendorRecords: Array<SliceVendorRecord & { key: string }> } {
  const live = new Map<string, GraphNode>(nodes.map((n) => [n.key, n]))
  const out = (n: GraphNode | null | undefined) => (n ? { key: n.key, label: n.label, props: n.props } : null)
  const from = (src: string, kind: string): GraphEdge[] => edges.filter((e) => e.src === src && e.kind === kind)
  const sourceOf = (key: string) => {
    const ds = live.get(from(key, 'fromSource')[0].dst)!
    return { view: ds.props.view as string, label: ds.label, department: ds.props.department as string }
  }
  const vendor = p.vendorTaxCode ? nodes.find((n) => n.kind === 'Vendor' && (n.props.taxCodes as string[] | undefined)?.includes(p.vendorTaxCode!)) ?? null : null
  const toVendor = (kind: string): GraphEdge[] => (vendor ? edges.filter((e) => e.kind === kind && e.dst === vendor.key && live.get(e.src)?.scope !== 'restricted') : [])
  return {
    budget: out(live.get(KEY.budget(p.unit, p.year))),
    nextBudget: out(live.get(KEY.budget(p.unit, p.year + 1))),
    unit: out(live.get(KEY.unit(p.unit))),
    submitter: out(nodes.find((n) => n.kind === 'Person' && n.props.username === p.submitter)),
    vendor: out(vendor),
    category: out(live.get(KEY.category(p.category!))),
    peers: nodes.filter((n) => n.kind === 'Request' && n.key !== p.exclude && (n.props.year as number) >= p.year - 2 && (n.props.unit === p.unit
      || (vendor && n.props.vendor === vendor.key) || (p.category ? n.props.category === p.category : n.props.process === p.process))).map(out),
    vendorRecords: toVendor('sameAs').map((e) => ({ ...out(live.get(e.src))!, source: sourceOf(e.src) })),
    contacts: vendor ? from(vendor.key, 'sharesContact').map((e) => {
      const rec = live.get(e.dst)!
      const person = from(rec.key, 'sameAs').map((s) => live.get(s.dst)).find((n) => n?.kind === 'Person')
      return { via: e.props.via, tail: e.props.tail, record: { key: rec.key, label: rec.label },
        person: person ? { ...out(person), unitLabel: live.get(KEY.unit(person.props.unit as string))?.label ?? null } : null }
    }) : [],
    assets: toVendor('suppliedBy').map((e) => ({ ...out(live.get(e.src))!, source: sourceOf(e.src) })).sort((a, b) => (a.key < b.key ? -1 : 1)),
    conflicts: vendor ? conflicts.filter((c) => c.doi_tuong === vendor.key).map((c) => ({ concept: c.noi_dung.concept,
      master: c.noi_dung.master?.department ?? null, deviating: c.noi_dung.deviating?.department ?? null,
      ...(c.noi_dung.master?.label ? { masterSource: c.noi_dung.master.label } : {}),
      ...(c.noi_dung.deviating?.label ? { deviatingSource: c.noi_dung.deviating.label } : {}), state: 'mo' })) : [],
    state: { version: 1, syncedAt, error: null, errorAt: null },
  } as unknown as ImpactSlice & { vendorRecords: Array<SliceVendorRecord & { key: string }> }
}

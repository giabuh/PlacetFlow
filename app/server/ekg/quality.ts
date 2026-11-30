// SPDX-License-Identifier: Apache-2.0
// Data quality across departments (spec 2, C4-C5): a record that only names a vendor gets proposed matches by a fixed,
// explainable word rule, and a key value the records of one vendor disagree on becomes a conflict for the department whose
// value differs from the master source. Pure: the rows the sync reads in, the proposals for api.ekg_de_xuat_dong_bo out.
// Records of personal sources never enter, and neither do entities a personal record belongs to (they are restricted).
import { CONFLICT, CONCEPT_LABEL, foldName } from './concepts.ts'
import { recordsOf, resolveVendors } from './resolve.ts'
import { T } from './thresholds.ts'
import type {
  ConflictConcept,
  ConflictSourceInfo,
  DataConflict,
  LinkRow,
  MatchProposal,
  QualityItem,
  RegistryEntry,
  ResolvedRecord,
  ResolvedVendors,
} from './types.ts'

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)
const membersOf = (records: ResolvedRecord[], vendors: ResolvedVendors): Map<string, ResolvedRecord[]> => {
  const members = new Map<string, ResolvedRecord[]>()
  for (const r of records) {
    const v = vendors.entityOf.get(r.key)
    if (v && !r.personal) members.set(v.entity, [...(members.get(v.entity) ?? []), r])
  }
  return members
}

export function proposeMatches({ records, vendors, links = [], registry }: {
  records: ResolvedRecord[]
  vendors: ResolvedVendors
  links?: LinkRow[]
  registry: RegistryEntry[]
}): MatchProposal[] {
  const source = new Map(registry.map((e) => [e.view, e]))
  const confirmed = new Set(links.filter((l) => l.trang_thai === 'dong-y').map((l) => `${l.view}\n${l.record_id}`))
  const rejected = new Set(links.filter((l) => l.trang_thai === 'tu-choi').map((l) => `${l.view}\n${l.record_id}\n${l.vendor_key}`))
  const members = membersOf(records, vendors)
  const candidates = vendors.entities.filter((e) => !e.personal).map((e) => {
    const named = (members.get(e.key) ?? []).filter((r) => r.values.name)
    return { entity: e, named, words: new Set(named.flatMap((r) => foldName(r.values.name))) }
  })
  const out: MatchProposal[] = []
  for (const r of records) {
    if (r.personal || confirmed.has(`${r.view}\n${r.id}`)) continue
    const name = r.kind === 'Asset' ? r.values.vendorName
      : r.kind === 'Vendor' && !r.values.taxCode && !r.values.bankAccount ? r.values.name : null
    const words = [...new Set(foldName(name))]
    if (!words.length) continue
    const scored = candidates.map((c) => {
      const shared = words.filter((w) => c.words.has(w)).length
      return { c, shared, share: shared / words.length, jaccard: shared / new Set([...words, ...c.words]).size }
    }).filter((x) => x.share >= T.nameMatch.minShare && x.shared >= T.nameMatch.minWords && !rejected.has(`${r.view}\n${r.id}\n${x.c.entity.key}`))
      .sort((a, b) => b.share - a.share || b.jaccard - a.jaccard || cmp(a.c.entity.key, b.c.entity.key))
      .slice(0, T.nameMatch.maxCandidates)
    if (!scored.length) continue
    const s = source.get(r.view)
    out.push({
      subject: { key: r.key, view: r.view, id: r.id, kind: r.kind, name, department: s?.phong_ban ?? '', unit: s?.don_vi ?? '' } as MatchProposal['subject'],
      candidates: scored.map((x) => ({
        key: x.c.entity.key, label: x.c.entity.label, shared: x.shared, words: words.length, share: x.share,
        reason: `Trùng ${x.shared}/${words.length} từ sau khi bỏ dấu và các từ chỉ loại hình doanh nghiệp`,
        members: x.c.named.map((m) => ({ department: source.get(m.view)?.phong_ban ?? '', view: m.view, id: m.id, name: m.values.name })),
      })),
    })
  }
  return out
}

export function findConflicts({ records, vendors, registry }: {
  records: ResolvedRecord[]
  vendors: ResolvedVendors
  registry: RegistryEntry[]
}): DataConflict[] {
  const source = new Map(registry.map((e) => [e.view, e]))
  const info = (r: ResolvedRecord): ConflictSourceInfo => ({ view: r.view, label: source.get(r.view)?.nhan ?? '', department: source.get(r.view)?.phong_ban ?? '', unit: source.get(r.view)?.don_vi ?? '' })
  const members = membersOf(records, vendors)
  const out: DataConflict[] = []
  for (const e of vendors.entities.filter((x) => !x.personal)) {
    for (const concept of CONFLICT.Vendor as ConflictConcept[]) {
      const holders = (members.get(e.key) ?? []).filter((r) => r.values[concept])
      const values = [...new Set(holders.map((r) => r.values[concept]))].sort()
      if (values.length < 2) continue
      // The master is a record whose source owns this value (goc); with none, or two that disagree, nobody can be told which is right.
      const masters = holders.filter((r) => (source.get(r.view)?.goc ?? []).includes(`Vendor.${concept}`))
      const master = new Set(masters.map((r) => r.values[concept])).size === 1 ? masters[0] : null
      const base = { entity: e.key, entityLabel: e.label, concept, conceptLabel: (CONCEPT_LABEL as Record<string, string>)[concept], values,
        members: holders.map((r) => ({ ...info(r), id: r.id, value: r.values[concept], master: r === master })) }
      if (!master) { out.push({ ...base, master: null, deviating: null }); continue }
      const deviating = [...new Set(holders.filter((r) => r.values[concept] !== master.values[concept]).map((r) => r.view))].sort()
      for (const view of deviating) out.push({ ...base, master: info(master), deviating: info(holders.find((r) => r.view === view)!) })
    }
  }
  return out
}

// A conflict no master source settles goes to the system administrator, who picks the right value (Liên thông, luồng ghi).
export const ADMIN_UNIT = 'quan-tri-he-thong'

export const qualityItems = ({ matches, conflicts }: { matches: MatchProposal[]; conflicts: DataConflict[] }): QualityItem[] => [
  ...matches.map((m) => ({
    loai: 'gop' as const, khoa_van_tay: `gop:${m.subject.view}:${m.subject.id}:${m.candidates.map((c) => c.key).sort().join(',')}`,
    doi_tuong: m.subject.key, don_vi: m.subject.unit,
    noi_dung: { ...m, title: `Xác nhận nhà cung cấp: “${m.subject.name}” (${m.subject.department})` },
  })),
  ...conflicts.map((c) => ({
    loai: 'xung-dot' as const, khoa_van_tay: `xung-dot:${c.entity}:${c.concept}:${c.deviating?.view ?? '-'}:${c.values.join(',')}`,
    doi_tuong: c.entity, don_vi: c.deviating?.unit ?? ADMIN_UNIT,
    noi_dung: { ...c, title: `Dữ liệu lệch: ${c.conceptLabel} của ${c.entityLabel}` },
  })),
]

// The rows readSources returns: the active registry, the records of each view, the confirmed and rejected links.
export function qualityOf(rows: { registry: RegistryEntry[]; records: Record<string, Array<Record<string, unknown>>>; links?: LinkRow[] }): QualityItem[] {
  const records = rows.registry.flatMap((e) => recordsOf(e, rows.records[e.view] ?? []))
  const vendors = resolveVendors(records)
  return qualityItems({
    matches: proposeMatches({ records, vendors, links: rows.links ?? [], registry: rows.registry }),
    conflicts: findConflicts({ records, vendors, registry: rows.registry }),
  })
}

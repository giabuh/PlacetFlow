// SPDX-License-Identifier: Apache-2.0
// The data dictionary of the system administrator (spec D1): per shared concept, which sources carry it, which is its master and
// which processes read it; and the spent-budget check between the ledger and the graph. Pure: the route does the reads.
import { CONCEPTS, CONCEPT_LABEL, CONFLICT, KIND_LABEL } from './concepts.ts'
import type { CatalogColumnDef, KhaiNiemEntry, NganSachSoSanh, RegistryEntry, UnitRow } from './types.ts'

const ACTIVE = 'hoat-dong'

export function khaiNiemOf({ registry, catalog, links, processes }: {
  registry: Array<Pick<RegistryEntry, 'view' | 'nhan' | 'don_vi' | 'trang_thai' | 'khai_niem' | 'goc'>>
  catalog: Array<{ view: string; cot?: Record<string, CatalogColumnDef> | null }>
  links: Array<{ view: string; docLuc?: string | null }>
  processes: Array<{ key: string; name: string; lookups: string[] }>
}): KhaiNiemEntry[] {
  const cot = new Map(catalog.map((c) => [c.view, c.cot ?? {}]))
  const docLuc = new Map(links.map((l) => [l.view, l.docLuc ?? null]))
  return Object.entries(CONCEPTS).flatMap(([kind, concepts]) => concepts.map((concept) => {
    const ma = `${kind}.${concept}`
    const nguon = registry.flatMap((r) => Object.entries(r.khai_niem ?? {}).filter(([, v]) => v === ma).map(([col]) => ({
      view: r.view, nhan: r.nhan, cot: col, nhanCot: cot.get(r.view)?.[col]?.nhan ?? null, donVi: r.don_vi ?? null,
      trangThai: r.trang_thai, docLuc: docLuc.get(r.view) ?? null,
    })))
    const active = nguon.filter((n) => n.trangThai === ACTIVE)
    const goc = registry.filter((r) => r.trang_thai === ACTIVE && (r.goc ?? []).includes(ma) && nguon.some((n) => n.view === r.view))
      .map((r) => ({ view: r.view, nhan: r.nhan, donVi: r.don_vi ?? null }))
    const canhBao: Array<'chua-co-goc' | 'nhieu-goc'> = []
    if ((CONFLICT as Record<string, string[]>)[kind]?.includes(concept) && active.length) {
      if (!goc.length) canhBao.push('chua-co-goc')
      else if (goc.length > 1) canhBao.push('nhieu-goc')
    }
    const views = new Set(nguon.map((n) => n.view))
    const quyTrinh = processes.filter((p) => p.lookups.some((v) => views.has(v))).sort((a, b) => a.name.localeCompare(b.name, 'vi'))
      .map((p) => ({ key: p.key, ten: p.name }))
    return { ma, nhan: (CONCEPT_LABEL as Record<string, string>)[concept], loai: kind, loaiNhan: (KIND_LABEL as Record<string, string>)[kind], goc, nguon, quyTrinh, canhBao }
  }))
}

// The ledger figure against the graph figure per unit; a side without the unit is null.
export function soSanhNganSach(
  soGhi: Array<{ don_vi: string; da_duyet: number | string }>,
  doThi: Array<{ don_vi: string; da_duyet: number | string }>,
  units: Array<Pick<UnitRow, 'ma_dv' | 'ten'>>,
): NganSachSoSanh[] {
  const a = new Map(soGhi.map((r) => [r.don_vi, Number(r.da_duyet)]))
  const b = new Map(doThi.map((r) => [r.don_vi, Number(r.da_duyet)]))
  const name = new Map(units.map((u) => [u.ma_dv, u.ten]))
  return [...new Set([...a.keys(), ...b.keys()])].sort().map((donVi) => {
    const x = a.get(donVi) ?? null
    const y = b.get(donVi) ?? null
    return { donVi, tenDonVi: name.get(donVi) ?? donVi, soGhi: x, doThi: y, khop: x !== null && y !== null && x === y }
  })
}

// SPDX-License-Identifier: Apache-2.0
// AI intake service account (tro-ly-tiep-nhan), shared intake template deployment, and contract verification.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HttpError } from '../errors.ts'
import { loadSources } from '../sources/lookup.ts'
import { deployPackage, latestIsSame } from '../workflow/deploy.ts'
import type { GwCall, PackageXmlFile, SourceRegistry } from '../workflow/types.ts'
import type { SourceGw } from '../sources/types.ts'
import type { GwFn } from './nguon-tri-thuc.ts'
import { kiemHopDong } from './hop-dong-quy-trinh.ts'

export const TRO_LY = 'tro-ly-tiep-nhan'
export const MAU_CHUNG_KEY = 'tiep-nhan-khach'
export const NHOM_TIEP_KHACH_RE = /^[a-z0-9-]{1,40}$/

const enc = encodeURIComponent
const DEFAULT_TEMPLATE_DIR = fileURLToPath(new URL('../../processes/kenh-khach', import.meta.url))

export async function damBaoTroLy(gw: GwFn, svc: string, donVi: string): Promise<void> {
  const dv = donVi.trim()
  if (!dv) {
    throw new HttpError(422, 'Chưa xác định được đơn vị để tạo tài khoản Trợ lý tiếp nhận')
  }
  await gw(svc, '/data/ns_can_bo?on_conflict=ma_cb', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates',
    body: {
      ma_cb: TRO_LY,
      ho_ten: 'Trợ lý tiếp nhận',
      don_vi: dv,
      chuc_vu: 'Trợ lý AI',
    },
  })
}

export async function timDonViTroLy(gw: GwFn, svc: string, nguoiNhanMacDinh: string): Promise<string> {
  const maCb = nguoiNhanMacDinh.trim()
  if (maCb) {
    const rows = await gw(svc, `/data/can_bo?ma_cb=eq.${enc(maCb)}&select=don_vi`).catch(() => []) as Array<{ don_vi?: string }>
    const found = String(rows?.[0]?.don_vi ?? '').trim()
    if (found) return found
  }
  const units = await gw(svc, '/data/ns_don_vi?select=ma_dv&limit=1').catch(() => []) as Array<{ ma_dv?: string; ma?: string }>
  const fallback = String(units?.[0]?.ma_dv ?? units?.[0]?.ma ?? '').trim()
  if (!fallback) {
    throw new HttpError(422, 'Chưa có đơn vị nhân sự nào để tạo tài khoản Trợ lý tiếp nhận')
  }
  return fallback
}

export function dienMauChung(bpmn: string, dmn: string, nhom: string): { bpmn: string; dmn: string } {
  const clean = nhom.trim()
  if (!NHOM_TIEP_KHACH_RE.test(clean)) {
    throw new HttpError(400, 'Mã nhóm tiếp khách không hợp lệ (chỉ gồm chữ thường, số và dấu gạch ngang, 1–40 ký tự)')
  }
  return {
    bpmn: bpmn.replaceAll('{{NHOM}}', clean),
    dmn: dmn.replaceAll('{{NHOM}}', clean),
  }
}

export async function trienKhaiMauChung(
  gw: GwFn,
  svc: string,
  nhom: string,
  opts: { templateDir?: string } = {},
): Promise<{ key: string; deploymentId: string; unchanged?: boolean }> {
  const clean = nhom.trim()
  if (!NHOM_TIEP_KHACH_RE.test(clean)) {
    throw new HttpError(422, 'Vui lòng chọn nhóm tiếp khách hợp lệ trước khi bật Kênh khách hàng AI')
  }
  const roles = await gw(svc, '/data/vai_tro?select=ma') as Array<{ ma?: string }>
  if (!Array.isArray(roles) || !roles.some((r) => r?.ma === clean)) {
    throw new HttpError(422, `Nhóm tiếp khách "${clean}" chưa có trong danh sách vai trò của hệ thống`)
  }
  const dir = opts.templateDir ?? DEFAULT_TEMPLATE_DIR
  const bpmnRaw = readFileSync(join(dir, `${MAU_CHUNG_KEY}.bpmn20.xml`), 'utf8')
  const dmnRaw = readFileSync(join(dir, `${MAU_CHUNG_KEY}.chia-khach.dmn`), 'utf8')
  const filled = dienMauChung(bpmnRaw, dmnRaw, clean)
  const files: PackageXmlFile[] = [
    { name: `${MAU_CHUNG_KEY}.bpmn20.xml`, xml: filled.bpmn },
    { name: `${MAU_CHUNG_KEY}.chia-khach.dmn`, xml: filled.dmn },
  ]
  const same = await latestIsSame(gw as GwCall, svc, files)
  if (same) return { key: same.key, deploymentId: same.deploymentId, unchanged: true }
  const sources: SourceRegistry = await loadSources(gw as SourceGw, svc)
  const deployed = await deployPackage(gw as GwCall, svc, files, sources, new Map())
  return { key: deployed.key, deploymentId: deployed.deploymentId }
}

export async function timDinhNghiaMoiNhat(
  gw: GwFn,
  svc: string,
  processKey: string,
): Promise<{ id: string; key: string } | null> {
  const key = processKey.trim()
  if (!key) return null
  const defs = await gw(
    svc,
    `/workflow/repository/process-definitions?key=${enc(key)}&latest=true`,
  ) as { data?: Array<{ id: string; key: string }> } | null
  return defs?.data?.[0] ?? null
}

export async function kiemTraHopDongDaTrienKhai(
  gw: GwFn,
  svc: string,
  def: { id: string; key: string },
  rawXml?: (svc: string, definitionId: string) => Promise<string>,
): Promise<{ buocTiepKhach: string[] }> {
  const xml = rawXml
    ? await rawXml(svc, def.id)
    : await gw(svc, `/workflow/repository/process-definitions/${enc(def.id)}/resourcedata`, { raw: true }) as string
  const check = kiemHopDong(String(xml ?? ''))
  if (!check.ok) {
    throw new HttpError(422, `Quy trình "${def.key}" không đạt hợp đồng kênh khách hàng: ${check.loi.join('; ')}`)
  }
  return { buocTiepKhach: check.buocTiepKhach }
}

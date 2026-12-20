// SPDX-License-Identifier: Apache-2.0
// AI intake service account (tro-ly-tiep-nhan), shared intake template deployment, contract verification,
// and Flowable-backed customer case management (open case lookup, holder cache, claim/unclaim/reassign).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { FastifyBaseLogger } from 'fastify'
import { HttpError } from '../errors.ts'
import { upstreamStatusOf } from '../requests/access.ts'
import { loadSources } from '../sources/lookup.ts'
import { deployPackage, latestIsSame } from '../workflow/deploy.ts'
import type { GwCall, PackageXmlFile, SourceRegistry } from '../workflow/types.ts'
import type { SourceGw } from '../sources/types.ts'
import type { GwFn } from './nguon-tri-thuc.ts'
import { kiemHopDong } from './hop-dong-quy-trinh.ts'
import { canGapNguoi, laSenderThat, type LyDoHoSo } from './kenh-khach.ts'
import type { CheDoKenh, KhachTuKenhRow, TruyenThongCauHinh } from './types.ts'

export const TRO_LY = 'tro-ly-tiep-nhan'
export const MAU_CHUNG_KEY = 'tiep-nhan-khach'
export const NHOM_TIEP_KHACH_RE = /^[a-z0-9-]{1,40}$/
export const CACHE_GIU_TTL_MS = 30_000

const MAX_CACHE_GIU = 2_000
const enc = encodeURIComponent
const DEFAULT_TEMPLATE_DIR = fileURLToPath(new URL('../../processes/kenh-khach', import.meta.url))

const INTERNAL_NHU_CAU_PATTERNS: readonly RegExp[] = [
  /^Nhân viên chủ động nhận khách$/i,
  /^Nhân viên tạm dừng trả lời tự động$/i,
  /^Quản lý giao khách cho\b/i,
  /^Đến hạn gọi điện chăm sóc/i,
  /^Khách (xin gặp|đề nghị giảm giá|muốn được gọi|phàn nàn|để lại số)/i,
  /^Trả lời tự động bị Quy chế giữ lại/i,
]

function laNhuCauKhongThuc(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed) return true
  if (canGapNguoi(trimmed)) return true
  return INTERNAL_NHU_CAU_PATTERNS.some((re) => re.test(trimmed))
}

export function chuanHoaNhuCau(raw: string, sanPham: string, chiNhanh: string): string {
  const trimmed = raw.trim()
  if (!laNhuCauKhongThuc(trimmed)) return trimmed
  const sp = sanPham.trim()
  const cn = chiNhanh.trim()
  if (sp && sp !== 'Chưa rõ') {
    return `Tư vấn đăng ký ${sp}${cn && cn !== 'Chưa rõ' ? ` (${cn})` : ''}`
  }
  return 'Tư vấn chương trình phù hợp'
}

export type Log = Pick<FastifyBaseLogger, 'warn' | 'error' | 'info'>

export type StartRequestFn = (
  svc: string,
  username: string,
  processId: string,
  values: unknown,
  log: FastifyBaseLogger,
) => Promise<{ process_instance_id: string }>

export type HoSoMo = {
  processInstanceId: string
  taskId: string | null
  nguoiGiu: string
  nhom: string[]
  khachId: string
}

export type HoSoDeps = {
  gw: GwFn
  svc: string
  cauHinh: TruyenThongCauHinh
  startRequest: StartRequestFn
  log: Log
}

export type DamBaoHoSoInput = {
  senderId: string
  hoTen: string
  sdt: string
  sanPham: string
  chiNhanh: string
  nhuCau: string
  nguonKenh: string
  baiId: string | null
  lyDo: { lyDo: LyDoHoSo; moTa: string }
}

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
    throw new HttpError(422, 'Vui lòng chọn nhóm tiếp khách hợp lệ trước khi bật Kênh khách hàng')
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

// ---------------- Task 5: Flowable-backed customer case, holder cache, claim/reassign ----------------

type CacheGiuEntry = {
  value: { coHoSoMo: boolean; nguoiGiu: string }
  expiresAt: number
}

const cacheGiu = new Map<string, CacheGiuEntry>()
let cacheEpoch = 0
const damBaoQueue = new Map<string, Promise<unknown>>()

function serialSender<T>(senderId: string, fn: () => Promise<T>): Promise<T> {
  const prev = damBaoQueue.get(senderId) ?? Promise.resolve()
  const run = prev.then(fn)
  const tail = run.catch(() => undefined)
  damBaoQueue.set(senderId, tail)
  void tail.then(() => {
    if (damBaoQueue.get(senderId) === tail) damBaoQueue.delete(senderId)
  })
  return run
}

function statusOf(err: unknown): number {
  const up = upstreamStatusOf(err)
  if (up) return up
  const s = (err as { status?: unknown } | null)?.status
  return typeof s === 'number' ? s : 0
}

function gopGhiChu(cu: string | undefined, moi: string): string {
  const prev = (cu ?? '').trim()
  const add = moi.trim()
  if (!add) return prev
  if (!prev) return add.slice(0, 500)
  if (prev.includes(add)) return prev
  const joined = `${prev} | ${add}`
  return joined.length <= 500 ? joined : joined.slice(-500)
}

async function docTaskMo(
  gw: GwFn,
  svc: string,
  processInstanceId: string,
): Promise<{ taskId: string | null; nguoiGiu: string; nhom: string[] }> {
  const taskPage = await gw(svc, '/workflow/query/tasks', {
    method: 'POST',
    body: { processInstanceId, includeProcessVariables: false },
  }) as { data?: Array<{ id?: string; assignee?: string | null }> } | null
  const task = taskPage?.data?.[0] ?? null
  if (!task?.id) {
    return { taskId: null, nguoiGiu: '', nhom: [] }
  }
  const links = await gw(svc, `/workflow/runtime/tasks/${enc(task.id)}/identitylinks`) as Array<{
    type?: string
    group?: string | null
  }> | null
  const nhom = Array.isArray(links)
    ? [...new Set(links.filter((l) => l?.type === 'candidate' && l.group).map((l) => String(l.group)))]
    : []
  return {
    taskId: task.id,
    nguoiGiu: (task.assignee ?? '').trim(),
    nhom,
  }
}

async function timHoSoMoChiTiet(
  gw: GwFn,
  svc: string,
  senderId: string,
): Promise<{ hoSo: HoSoMo; row: KhachTuKenhRow } | null> {
  const sid = senderId.trim()
  if (!sid) return null

  const rows = await gw(
    svc,
    `/data/khach_tu_kenh?sender_id=eq.${enc(sid)}&process_instance_id=not.is.null&order=tao_luc.desc&limit=1`,
  ) as KhachTuKenhRow[] | null
  const row = Array.isArray(rows) ? rows[0] ?? null : null
  const pid = row?.process_instance_id?.trim()
  if (!row || !pid) return null

  let pi: unknown
  try {
    pi = await gw(svc, `/workflow/runtime/process-instances/${enc(pid)}`)
  } catch (err) {
    if (statusOf(err) === 404) return null
    throw err
  }
  if (pi && typeof pi === 'object' && (pi as { ended?: boolean }).ended === true) {
    return null
  }

  const taskInfo = await docTaskMo(gw, svc, pid)
  return {
    row,
    hoSo: {
      processInstanceId: pid,
      taskId: taskInfo.taskId,
      nguoiGiu: taskInfo.nguoiGiu,
      nhom: taskInfo.nhom,
      khachId: row.id ?? '',
    },
  }
}

export async function timHoSoMo(gw: GwFn, svc: string, senderId: string): Promise<HoSoMo | null> {
  const found = await timHoSoMoChiTiet(gw, svc, senderId)
  return found?.hoSo ?? null
}

export async function damBaoHoSo(
  deps: HoSoDeps,
  input: DamBaoHoSoInput,
): Promise<{ hoSo: HoSoMo; moi: boolean }> {
  const sid = input.senderId.trim()
  if (!sid) throw new HttpError(400, 'Thiếu mã khách hàng (senderId)')

  return serialSender(sid, async () => {
    const lyDoCanNguoi = input.lyDo.moTa.trim().slice(0, 500)

    const existing = await timHoSoMoChiTiet(deps.gw, deps.svc, sid)
    if (existing) {
      const sdtMoi = input.sdt.trim()
      const ghiChuMoi = gopGhiChu(existing.row.ghi_chu_nho, lyDoCanNguoi)
      const patch: Record<string, unknown> = {
        lan_tuong_tac_cuoi: new Date().toISOString(),
      }
      if (sdtMoi) patch.sdt = sdtMoi
      if (ghiChuMoi) patch.ghi_chu_nho = ghiChuMoi
      if (existing.hoSo.khachId) {
        await deps.gw(deps.svc, `/data/khach_tu_kenh?id=eq.${enc(existing.hoSo.khachId)}`, {
          method: 'PATCH',
          prefer: 'return=representation',
          body: patch,
        })
      }
      xoaCacheGiu(sid)
      return { hoSo: existing.hoSo, moi: false }
    }

    const def = await timDinhNghiaMoiNhat(deps.gw, deps.svc, deps.cauHinh.quy_trinh_khach)
    if (!def) {
      throw new HttpError(422, `Chưa triển khai quy trình nhận khách "${deps.cauHinh.quy_trinh_khach}"`)
    }

    // Look up the single latest row by tao_luc DESC BEFORE startRequest so we:
    // 1. Preserve stored customer details when input is sparse (e.g., manual claim / "cho gặp người").
    // 2. Only reuse a prospect row (process_instance_id == null) if it IS the latest row,
    //    never patching an older prospect behind a newer closed case (which would hide the new open case).
    const latestRows = await deps.gw(
      deps.svc,
      `/data/khach_tu_kenh?sender_id=eq.${enc(sid)}&order=tao_luc.desc&limit=1`,
    ) as KhachTuKenhRow[] | null
    const latestRow = Array.isArray(latestRows) ? latestRows[0] ?? null : null
    const prospect = latestRow && !latestRow.process_instance_id?.trim() ? latestRow : null

    const hoTenKhach = input.hoTen.trim() || latestRow?.ho_ten?.trim() || 'Khách từ Facebook'
    const sanPham = input.sanPham.trim() || latestRow?.san_pham?.trim() || 'Chưa rõ'
    const chiNhanh = input.chiNhanh.trim() || latestRow?.chi_nhanh?.trim() || 'Chưa rõ'
    const sdt = input.sdt.trim() || latestRow?.sdt?.trim() || ''
    const inputNhuCau = input.nhuCau.trim()
    const storedNhuCau = latestRow?.nhu_cau?.trim() || ''
    const nhuCauRaw = !laNhuCauKhongThuc(inputNhuCau)
      ? inputNhuCau
      : (!laNhuCauKhongThuc(storedNhuCau) ? storedNhuCau : inputNhuCau || storedNhuCau)
    const nhuCau = chuanHoaNhuCau(nhuCauRaw, sanPham, chiNhanh)
    const nguonKenh = input.nguonKenh.trim() || 'messenger'
    const baiIdClean = input.baiId?.trim() || latestRow?.bai_id?.trim() || null
    const title = `Khách ${hoTenKhach}${sdt ? ` (${sdt})` : ''} - ${sanPham}`.slice(0, 120)

    const started = await deps.startRequest(
      deps.svc,
      TRO_LY,
      def.id,
      {
        title,
        hoTenKhach,
        sdt,
        sanPham,
        chiNhanh,
        nhuCau,
        nguonKenh,
        senderId: sid,
        lyDoCanNguoi,
        baiId: baiIdClean ?? '',
      },
      deps.log as FastifyBaseLogger,
    )
    const processInstanceId = started.process_instance_id

    const nowIso = new Date().toISOString()
    const quyTrinh = def.key || deps.cauHinh.quy_trinh_khach

    let khachId = ''
    if (prospect?.id) {
      const patched = await deps.gw(deps.svc, `/data/khach_tu_kenh?id=eq.${enc(prospect.id)}`, {
        method: 'PATCH',
        prefer: 'return=representation',
        body: {
          ho_ten: hoTenKhach,
          ...(sdt ? { sdt } : {}),
          ...(baiIdClean ? { bai_id: baiIdClean } : {}),
          san_pham: sanPham,
          chi_nhanh: chiNhanh,
          nhu_cau: nhuCau,
          quy_trinh: quyTrinh,
          process_instance_id: processInstanceId,
          giai_doan: 'da-mo-ho-so',
          nguoi_phu_trach: '',
          ghi_chu_nho: gopGhiChu(prospect.ghi_chu_nho, lyDoCanNguoi),
          lan_tuong_tac_cuoi: nowIso,
          tao_luc: nowIso,
        },
      }) as KhachTuKenhRow[] | null
      khachId = Array.isArray(patched) ? (patched[0]?.id ?? prospect.id) : prospect.id
    } else {
      const cheDo: CheDoKenh = laSenderThat(sid) && deps.cauHinh.che_do === 'facebook' ? 'facebook' : 'sandbox'
      const created = await deps.gw(deps.svc, '/data/khach_tu_kenh', {
        method: 'POST',
        prefer: 'return=representation',
        body: {
          bai_id: baiIdClean,
          sender_id: sid,
          ho_ten: hoTenKhach,
          sdt,
          san_pham: sanPham,
          chi_nhanh: chiNhanh,
          nhu_cau: nhuCau,
          che_do: cheDo,
          quy_trinh: quyTrinh,
          process_instance_id: processInstanceId,
          giai_doan: 'da-mo-ho-so',
          nguoi_phu_trach: '',
          ghi_chu_nho: lyDoCanNguoi,
          lan_tuong_tac_cuoi: nowIso,
        },
      }) as KhachTuKenhRow[] | null
      khachId = Array.isArray(created) ? (created[0]?.id ?? '') : ''
    }

    xoaCacheGiu(sid)

    const taskInfo = await docTaskMo(deps.gw, deps.svc, processInstanceId).catch((err) => {
      deps.log.warn({ err, processInstanceId, senderId: sid }, 'ho-so-khach: failed to read initial task after case creation')
      return { taskId: null, nguoiGiu: '', nhom: [] as string[] }
    })

    return {
      moi: true,
      hoSo: {
        processInstanceId,
        taskId: taskInfo.taskId,
        nguoiGiu: taskInfo.nguoiGiu,
        nhom: taskInfo.nhom,
        khachId,
      },
    }
  })
}

export function xoaCacheGiu(senderId: string): void {
  cacheEpoch++
  const key = senderId.trim()
  if (key) cacheGiu.delete(key)
}

export function xoaToanBoCacheGiu(): void {
  cacheEpoch++
  cacheGiu.clear()
}

export async function nguoiGiu(
  gw: GwFn,
  svc: string,
  senderId: string,
  opts?: { now?: number; log?: Log },
): Promise<{ coHoSoMo: boolean; nguoiGiu: string }> {
  const key = senderId.trim()
  if (!key) return { coHoSoMo: false, nguoiGiu: '' }

  const now = opts?.now ?? Date.now()
  const hit = cacheGiu.get(key)
  if (hit && hit.expiresAt > now) {
    return { ...hit.value }
  }

  const epoch = cacheEpoch
  try {
    const hoSo = await timHoSoMo(gw, svc, key)
    const value = hoSo
      ? { coHoSoMo: true, nguoiGiu: hoSo.nguoiGiu }
      : { coHoSoMo: false, nguoiGiu: '' }
    if (cacheEpoch === epoch) {
      if (cacheGiu.size >= MAX_CACHE_GIU && !cacheGiu.has(key)) {
        for (const [k, entry] of cacheGiu) {
          if (entry.expiresAt <= now) cacheGiu.delete(k)
        }
        if (cacheGiu.size >= MAX_CACHE_GIU) {
          const oldest = cacheGiu.keys().next().value
          if (oldest !== undefined) cacheGiu.delete(oldest)
        }
      }
      cacheGiu.set(key, { value, expiresAt: now + CACHE_GIU_TTL_MS })
    }
    return { ...value }
  } catch (err) {
    opts?.log?.warn({ err, senderId: key }, 'ho-so-khach: failed to look up holder, failing closed')
    return { coHoSoMo: true, nguoiGiu: '?' }
  }
}

export async function nhanViec(
  gw: GwFn,
  svc: string,
  taskId: string,
  user: string,
  senderId?: string,
): Promise<'ok' | 'da-co-nguoi'> {
  const tid = taskId.trim()
  const u = user.trim()
  if (!tid || !u) throw new HttpError(400, 'Thiếu mã việc hoặc người nhận')

  const task = await gw(svc, `/workflow/runtime/tasks/${enc(tid)}`) as { assignee?: string | null } | null
  const current = (task?.assignee ?? '').trim()
  if (current && current !== u) {
    if (senderId) xoaCacheGiu(senderId)
    return 'da-co-nguoi'
  }
  if (current === u) {
    if (senderId) xoaCacheGiu(senderId)
    return 'ok'
  }

  try {
    await gw(svc, `/workflow/runtime/tasks/${enc(tid)}`, {
      method: 'POST',
      body: { action: 'claim', assignee: u },
    })
    if (senderId) xoaCacheGiu(senderId)
    return 'ok'
  } catch (err) {
    if (statusOf(err) === 409) {
      if (senderId) xoaCacheGiu(senderId)
      return 'da-co-nguoi'
    }
    throw err
  }
}

export async function boNhan(
  gw: GwFn,
  svc: string,
  taskId: string,
  senderId?: string,
): Promise<void> {
  const tid = taskId.trim()
  if (!tid) throw new HttpError(400, 'Thiếu mã việc')
  await gw(svc, `/workflow/runtime/tasks/${enc(tid)}`, {
    method: 'POST',
    body: { action: 'claim', assignee: null },
  })
  if (senderId) xoaCacheGiu(senderId)
}

export async function giaoLai(
  gw: GwFn,
  svc: string,
  taskId: string,
  toUser: string,
  senderId?: string,
): Promise<void> {
  const tid = taskId.trim()
  const target = toUser.trim()
  if (!tid || !target) throw new HttpError(400, 'Thiếu mã việc hoặc người được giao')
  await gw(svc, `/workflow/runtime/tasks/${enc(tid)}`, {
    method: 'POST',
    body: { action: 'claim', assignee: null },
  })
  try {
    await gw(svc, `/workflow/runtime/tasks/${enc(tid)}`, {
      method: 'POST',
      body: { action: 'claim', assignee: target },
    })
  } finally {
    if (senderId) xoaCacheGiu(senderId)
  }
}

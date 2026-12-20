// SPDX-License-Identifier: Apache-2.0
// Bot hooks, Flowable-backed Conversations & Consultant Task routes, takeover notifications, and 60s worker.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { HttpError } from '../errors.ts'
import { upstreamStatusOf } from '../requests/access.ts'
import { byTag, NS, parseXml } from '../workflow/bpmn.ts'
import { keyOf } from '../workflow/system.ts'
import type { ChatFn } from '../ai/types.ts'
import {
  dangTrongLichDayDu,
  dungLichChamSoc,
  loaiTuDb,
  NUT_UU_DAI,
  quyetDinhBuoc,
  taoLichChamSoc,
  type QuyetDinhBuoc,
} from './cham-soc.ts'
import { guiTinMessenger, guiTinUuDaiDaDongY, guiYeuCauNhanUuDai } from './facebook.ts'
import {
  boNhan,
  damBaoHoSo,
  giaoLai,
  nguoiGiu,
  nhanViec,
  NHOM_TIEP_KHACH_RE,
  timDinhNghiaMoiNhat,
  timHoSoMo,
  TRO_LY,
  xoaCacheGiu,
  type HoSoDeps,
  type HoSoMo,
  type Log,
  type StartRequestFn,
} from './ho-so-khach.ts'
import {
  canGapNguoi,
  cheDoTraLoi,
  hetHanGiu,
  laDongYUuDai,
  laQuanLy,
  laSenderThat,
  laTuChoiChamSoc,
  lyDoLapHoSo,
  type CheDoTraLoi,
} from './kenh-khach.ts'
import { tachPhanTram, tachSoTienVnd } from './kiem-soat.ts'
import { chonSanPhamPhuHop } from './luong-khach.ts'
import { docCauHinh, docQuyCheTruyenThong, docSanPhamTuEkg, type GwFn } from './nguon-tri-thuc.ts'
import { hoTro, soanGoiYTraLoi } from './tro-ly-tu-van.ts'
import type {
  ChamSocBuocRow,
  CheDoKenh,
  GiaiDoanKhach,
  HoiThoaiRow,
  KhachTuKenhRow,
  SanPhamTriThuc,
  TruyenThongCauHinh,
  TuongTacFbRow,
} from './types.ts'

const enc = encodeURIComponent
const SENDER_RE = /^[A-Za-z0-9._:-]{1,120}$/
const TASK_ID_RE = /^[\w.:-]{1,120}$/
const CHO_QUA_LAU_MS = 3 * 60_000
const APP_FB_PAUSE_MS = 30 * 60_000
const NHOM_CACHE_TTL_MS = 60_000
const TRA_VE_ALERT_TTL_MS = 2 * 3_600_000
const MAX_TRA_VE_ALERTS = 100
const RETRY_HO_SO_PREFIX = '[CHO_LAP_HO_SO]'

export type IdpFn = <T = unknown>(
  path: string,
  opts?: { method?: string; body?: unknown },
) => Promise<{ status: number; body: T }>

export type TuVanRosterItem = {
  username: string
  ten: string
  nhom: string[]
}

export type KenhKhachDeps = {
  gw: GwFn
  bffToken: () => Promise<string>
  idp?: IdpFn
  startRequest: StartRequestFn
  env: NodeJS.ProcessEnv
  fetchFn: typeof fetch
  log: Log
  rawXml?: (svc: string, definitionId: string) => Promise<string>
  chat?: ChatFn
  now?: () => number
  pollDelayMs?: number
  pollAttempts?: number
}

export type HoiThoaiListRow = {
  senderId: string
  hoTen: string
  sanPham: string
  chiNhanh: string
  lyDo: string
  tinCuoi: string
  tinCuoiLuc: string | null
  choTu: string | null
  nguoiGiu: string
  taskId: string | null
  processInstanceId: string | null
  nhom?: string[]
  sdt?: string
}

export type TraVeAlert = {
  taskId: string
  senderId: string
  hoTen: string
  nguoiCu: string
  nhom: string[]
  phut: number
  luc: string
}

type FlowableTaskBrief = {
  id: string
  name?: string
  taskDefinitionKey?: string
  processInstanceId: string
  processDefinitionId: string
  assignee?: string | null
  createTime?: string | null
  variables?: Array<{ name: string; value: unknown }>
}

type IdentityLink = {
  type?: string
  group?: string | null
  user?: string | null
}

// ---------------- Lightweight hoi_thoai helpers (non-takeover columns only) ----------------

type HoiThoaiPatch = Partial<Pick<
  HoiThoaiRow,
  | 'ho_ten'
  | 'bai_id'
  | 'san_pham'
  | 'chi_nhanh'
  | 'che_do'
  | 'khach_nhan_cuoi'
  | 'nv_tra_loi_cuoi'
  | 'nhan_tu_app_fb'
  | 'dong_y_uu_dai'
  | 'uu_dai_token'
  | 'tu_choi_cham_soc'
>>

export async function docHoiThoai(gw: GwFn, svc: string, senderId: string): Promise<HoiThoaiRow | null> {
  const rows = await gw(svc, `/data/hoi_thoai?sender_id=eq.${enc(senderId)}&limit=1`).catch(() => []) as HoiThoaiRow[]
  return Array.isArray(rows) ? rows[0] ?? null : null
}

export async function damBaoHoiThoai(
  gw: GwFn,
  svc: string,
  seed: { senderId: string; hoTen?: string; baiId?: string | null; sanPham?: string; chiNhanh?: string; cheDo?: CheDoKenh },
): Promise<HoiThoaiRow | null> {
  const found = await docHoiThoai(gw, svc, seed.senderId)
  if (found) return found
  await gw(svc, '/data/hoi_thoai', {
    method: 'POST',
    prefer: 'resolution=ignore-duplicates',
    body: {
      sender_id: seed.senderId,
      ho_ten: (seed.hoTen ?? '').slice(0, 80),
      bai_id: seed.baiId ?? null,
      san_pham: (seed.sanPham ?? '').slice(0, 200),
      chi_nhanh: (seed.chiNhanh ?? '').slice(0, 80),
      che_do: seed.cheDo === 'facebook' ? 'facebook' : 'sandbox',
    },
  }).catch(() => null)
  return docHoiThoai(gw, svc, seed.senderId)
}

export async function capNhatHoiThoai(
  gw: GwFn,
  svc: string,
  senderId: string,
  patch: HoiThoaiPatch,
): Promise<HoiThoaiRow[]> {
  const rows = await gw(svc, `/data/hoi_thoai?sender_id=eq.${enc(senderId)}`, {
    method: 'PATCH',
    prefer: 'return=representation',
    body: { ...patch, cap_nhat_luc: new Date().toISOString() },
  }).catch(() => []) as HoiThoaiRow[]
  return Array.isArray(rows) ? rows : []
}

export function tamDungAppDenOf(
  ht: Pick<HoiThoaiRow, 'nhan_tu_app_fb' | 'nv_tra_loi_cuoi'> | null | undefined,
): string | null {
  if (!ht?.nhan_tu_app_fb || !ht.nv_tra_loi_cuoi) return null
  const ms = Date.parse(ht.nv_tra_loi_cuoi)
  if (Number.isNaN(ms)) return null
  return new Date(ms + APP_FB_PAUSE_MS).toISOString()
}

async function ghiTuongTac(gw: GwFn, svc: string, row: Partial<TuongTacFbRow>): Promise<void> {
  await gw(svc, '/data/tuong_tac_fb', {
    method: 'POST',
    body: {
      bai_id: row.bai_id ?? null,
      external_id: row.external_id ?? null,
      loai: row.loai ?? 'messenger',
      chieu: row.chieu ?? 'ra',
      che_do: row.che_do ?? 'sandbox',
      sender_id: row.sender_id,
      sender_name: row.sender_name ?? '',
      noi_dung: row.noi_dung ?? '',
      phan_hoi: row.phan_hoi ?? null,
      kiem_soat_ok: row.kiem_soat_ok ?? true,
      canh_bao: row.canh_bao ?? [],
      da_xu_ly: row.da_xu_ly ?? true,
    },
  }).catch(() => null)
}

// ---------------- Consultant group extraction from deployed DMN + BPMN (Spec 4.8) ----------------

const nhomCache = new Map<string, { groups: Set<string>; expiresAt: number }>()

export function xoaCacheNhomTuVan(): void {
  nhomCache.clear()
}

function addGroupIfValid(set: Set<string>, raw: string | null | undefined): void {
  const g = String(raw ?? '').trim().replace(/^["']|["']$/g, '').trim()
  if (g && NHOM_TIEP_KHACH_RE.test(g)) set.add(g)
}

export function trichNhomTuVanTuXml(bpmnXml: string, dmnXmls: readonly string[] = []): string[] {
  const groups = new Set<string>()
  if (bpmnXml.trim()) {
    try {
      const doc = parseXml(bpmnXml)
      for (const t of byTag(doc, NS.bpmn, 'userTask')) {
        const props = byTag(t, NS.flowable, 'formProperty')
        if (!props.some((p) => p.getAttribute('id') === 'decision')) continue
        const raw = t.getAttributeNS(NS.flowable, 'candidateGroups') || t.getAttribute('flowable:candidateGroups') || ''
        for (const part of raw.split(',')) addGroupIfValid(groups, part)
      }
    } catch { /* ignore malformed xml */ }
  }
  for (const xml of dmnXmls) {
    if (!xml.trim()) continue
    try {
      const doc = parseXml(xml)
      const outputs = Array.from(doc.getElementsByTagNameNS('*', 'output'))
      const targetIdx = outputs.findIndex((o) => o.getAttribute('name') === 'nhomTuVan')
      if (targetIdx >= 0) {
        const target = outputs[targetIdx]
        for (const v of Array.from(target.getElementsByTagNameNS('*', 'value'))) {
          if (v.getAttribute('from') === 'group') addGroupIfValid(groups, v.getAttribute('code'))
        }
        for (const ov of Array.from(target.getElementsByTagNameNS('*', 'outputValues'))) {
          const text = ov.textContent ?? ''
          for (const m of text.matchAll(/"([^"]+)"/g)) addGroupIfValid(groups, m[1])
        }
        for (const rule of Array.from(doc.getElementsByTagNameNS('*', 'rule'))) {
          const entries = Array.from(rule.getElementsByTagNameNS('*', 'outputEntry'))
          const entry = entries[targetIdx]
          if (entry?.textContent) addGroupIfValid(groups, entry.textContent)
        }
      }
    } catch { /* ignore malformed dmn */ }
  }
  return [...groups]
}

export async function docNhomTuVan(
  d: Pick<KenhKhachDeps, 'gw' | 'log' | 'rawXml' | 'now'>,
  svc: string,
  cauHinh: TruyenThongCauHinh,
): Promise<Set<string>> {
  const key = `${cauHinh.quy_trinh_khach}|${cauHinh.nhom_tiep_khach ?? ''}`
  const now = d.now?.() ?? Date.now()
  const hit = nhomCache.get(key)
  if (hit && hit.expiresAt > now) return new Set(hit.groups)

  const groups = new Set<string>()
  addGroupIfValid(groups, cauHinh.nhom_tiep_khach)

  try {
    let allDmnOk = true
    const def = await timDinhNghiaMoiNhat(d.gw, svc, cauHinh.quy_trinh_khach)
    if (def) {
      const bpmnXml = String(
        d.rawXml
          ? await d.rawXml(svc, def.id)
          : await d.gw(svc, `/workflow/repository/process-definitions/${enc(def.id)}/resourcedata`, { raw: true }),
      )
      const dmnXmls: string[] = []
      try {
        const doc = parseXml(bpmnXml)
        const dmnKeys = [...new Set(
          byTag(doc, NS.flowable, 'string')
            .filter((el) => (el.parentNode as Element | null)?.getAttribute?.('name') === 'decisionTableReferenceKey')
            .map((el) => (el.textContent ?? '').trim())
            .filter(Boolean),
        )]
        for (const dk of dmnKeys) {
          const found = await d.gw(svc, `/workflow-dmn/dmn-repository/decisions?key=${enc(dk)}&latest=true`)
            .catch(() => { allDmnOk = false; return null }) as { data?: Array<{ deploymentId: string; resourceName: string }> } | null
          const item = found?.data?.[0]
          if (!item?.deploymentId || !item?.resourceName) continue
          const dmn = await d.gw(
            svc,
            `/workflow-dmn/dmn-repository/deployments/${enc(item.deploymentId)}/resourcedata/${enc(item.resourceName)}`,
            { raw: true },
          ).catch(() => { allDmnOk = false; return '' }) as string
          if (dmn) dmnXmls.push(String(dmn))
        }
      } catch {
        allDmnOk = false
      }
      for (const g of trichNhomTuVanTuXml(bpmnXml, dmnXmls)) groups.add(g)
    }
    if (allDmnOk) {
      nhomCache.set(key, { groups: new Set(groups), expiresAt: now + NHOM_CACHE_TTL_MS })
    }
  } catch (err) {
    d.log.warn({ err, processKey: cauHinh.quy_trinh_khach }, 'kenh-khach: failed to load consultant groups from workflow')
  }

  return groups
}

export async function docDanhSachTuVan(
  d: Pick<KenhKhachDeps, 'gw' | 'idp' | 'log' | 'rawXml' | 'now'>,
  svc: string,
  cauHinh: TruyenThongCauHinh,
): Promise<TuVanRosterItem[]> {
  const groups = [...(await docNhomTuVan(d, svc, cauHinh))]
  const memberGroups = new Map<string, Set<string>>()
  const kcNames = new Map<string, string>()

  if (d.idp && groups.length) {
    const results = await Promise.all(
      groups.map(async (role) => {
        try {
          const res = await d.idp!<Array<{ username?: string; firstName?: string; lastName?: string; enabled?: boolean }>>(
            `/roles/${enc(role)}/users?first=0&max=200`,
          )
          if (res.status !== 200 || !Array.isArray(res.body)) return { role, users: [] }
          return { role, users: res.body }
        } catch (err) {
          d.log.warn({ err, role }, 'kenh-khach: failed to load members of consultant role')
          return { role, users: [] }
        }
      }),
    )
    for (const { role, users } of results) {
      for (const u of users) {
        const username = String(u?.username ?? '').trim()
        if (!username || username === TRO_LY || username.startsWith('service-account-') || u.enabled === false) continue
        let set = memberGroups.get(username)
        if (!set) { set = new Set(); memberGroups.set(username, set) }
        set.add(role)
        const full = [u.lastName, u.firstName].map((s) => String(s ?? '').trim()).filter(Boolean).join(' ')
        if (full && !kcNames.has(username)) kcNames.set(username, full)
      }
    }
  }

  const cfgNames = new Map<string, string>()
  for (const item of cauHinh.danh_sach_tu_van ?? []) {
    const u = String(item.username ?? '').trim()
    if (u && item.ten?.trim()) cfgNames.set(u, item.ten.trim())
  }
  if (memberGroups.size === 0) {
    for (const item of cauHinh.danh_sach_tu_van ?? []) {
      const u = String(item.username ?? '').trim()
      if (!u || u === TRO_LY || u.startsWith('service-account-')) continue
      if (!memberGroups.has(u)) memberGroups.set(u, new Set())
    }
    const defUser = String(cauHinh.nguoi_nhan_mac_dinh ?? '').trim()
    if (defUser && defUser !== TRO_LY && !defUser.startsWith('service-account-') && !memberGroups.has(defUser)) {
      memberGroups.set(defUser, new Set())
    }
  }

  if (memberGroups.size === 0) return []

  const staffRows = await d.gw(svc, '/data/ns_can_bo?select=ma_cb,ho_ten').catch(() => []) as Array<{ ma_cb?: string; ho_ten?: string }>
  const staffNames = new Map<string, string>()
  for (const r of Array.isArray(staffRows) ? staffRows : []) {
    const ma = String(r?.ma_cb ?? '').trim()
    const ten = String(r?.ho_ten ?? '').trim()
    if (ma && ten) staffNames.set(ma, ten)
  }

  return [...memberGroups.entries()]
    .map(([username, nhomSet]) => ({
      username,
      ten: staffNames.get(username) || kcNames.get(username) || cfgNames.get(username) || '',
      nhom: [...nhomSet].sort(),
    }))
    .sort((a, b) => (a.ten || a.username).localeCompare(b.ten || b.username, 'vi'))
}

// ---------------- Bot hooks (Spec 4.3, 4.4, 4.5, 4.11) ----------------

export async function truocBot(
  d: KenhKhachDeps,
  x: {
    senderId: string
    tinNhan: string
    cheDo: CheDoKenh
    hoTen?: string
    payload?: string
    messageId?: string
    baiId?: string | null
    token?: string
    pageId?: string
    svc?: string
    cauHinh?: TruyenThongCauHinh
  },
): Promise<{ xuLy: 'bot' | 'im-lang'; cheDo: CheDoTraLoi; lyDoImLang?: string; traLoi?: string; tuLichDayDu: boolean }> {
  const now = d.now?.() ?? Date.now()
  const nowIso = new Date(now).toISOString()
  const svc = x.svc ?? (await d.bffToken())

  const ht = await damBaoHoiThoai(d.gw, svc, {
    senderId: x.senderId,
    hoTen: x.hoTen,
    baiId: x.baiId ?? null,
    cheDo: x.cheDo,
  })
  const holder = await nguoiGiu(d.gw, svc, x.senderId, { now, log: d.log })
  const tamDungAppDen = tamDungAppDenOf(ht)
  const cheDo = cheDoTraLoi({
    coHoSoMo: holder.coHoSoMo,
    nguoiGiu: holder.nguoiGiu,
    tamDungAppDen,
    now,
  })

  const expiredAppPause = Boolean(ht?.nhan_tu_app_fb) && cheDo !== 'tam-dung-app'
  await capNhatHoiThoai(d.gw, svc, x.senderId, {
    khach_nhan_cuoi: nowIso,
    ...(expiredAppPause ? { nhan_tu_app_fb: false } : {}),
    ...(ht && !ht.ho_ten && x.hoTen ? { ho_ten: x.hoTen.slice(0, 80) } : {}),
  })

  const logIn = (daXuLy: boolean, phanHoi: string | null = null) => ghiTuongTac(d.gw, svc, {
    bai_id: x.baiId ?? null,
    external_id: x.messageId ?? null,
    chieu: 'vao',
    che_do: x.cheDo,
    sender_id: x.senderId,
    sender_name: x.hoTen || 'Khách Messenger',
    noi_dung: x.tinNhan,
    phan_hoi: phanHoi,
    da_xu_ly: daXuLy,
  })
  const logOut = (text: string) => ghiTuongTac(d.gw, svc, {
    bai_id: x.baiId ?? null,
    external_id: x.messageId ? `reply_${x.messageId}` : null,
    chieu: 'ra',
    che_do: x.cheDo,
    sender_id: x.senderId,
    sender_name: 'Trả lời tự động',
    noi_dung: text,
  })

  if (cheDo === 'im-lang' || cheDo === 'tam-dung-app') {
    // Still honor customer opt-out silently without replying over the consultant.
    if (laTuChoiChamSoc(x.tinNhan, x.payload)) {
      await capNhatHoiThoai(d.gw, svc, x.senderId, { tu_choi_cham_soc: true, dong_y_uu_dai: false })
      await dungLichChamSoc(d.gw, svc, x.senderId, 'Khách yêu cầu dừng nhận tin')
    }
    await logIn(false)
    const lyDoImLang = cheDo === 'tam-dung-app'
      ? 'Nhân viên vừa trả lời từ app Facebook (tạm dừng 30 phút)'
      : (holder.nguoiGiu === '?'
          ? 'Đang tạm dừng trả lời tự động để tránh trả lời chồng'
          : `${holder.nguoiGiu} đang tư vấn khách này`)
    return { xuLy: 'im-lang', cheDo, lyDoImLang, tuLichDayDu: false }
  }

  if (laTuChoiChamSoc(x.tinNhan, x.payload)) {
    await capNhatHoiThoai(d.gw, svc, x.senderId, { tu_choi_cham_soc: true, dong_y_uu_dai: false })
    await dungLichChamSoc(d.gw, svc, x.senderId, 'Khách yêu cầu dừng nhận tin')
    const traLoi = 'Dạ em đã dừng gửi tin chăm sóc cho anh/chị. Khi cần tư vấn, anh/chị cứ nhắn lại là có người hỗ trợ ngay ạ!'
    await logIn(true, traLoi)
    await logOut(traLoi)
    return { xuLy: 'im-lang', cheDo, traLoi, tuLichDayDu: false }
  }

  if (laDongYUuDai(x.tinNhan, x.payload)) {
    await capNhatHoiThoai(d.gw, svc, x.senderId, { dong_y_uu_dai: true, tu_choi_cham_soc: false })
    if (x.cheDo === 'facebook' && x.token && x.pageId && laSenderThat(x.senderId)) {
      const pageName = x.cauHinh?.page_name || 'trang'
      await guiYeuCauNhanUuDai(x.pageId, x.senderId, `Ưu đãi & lịch khai giảng từ ${pageName}`, x.token, d.fetchFn)
        .catch((err) => d.log.warn({ err: (err as Error).message }, 'kenh-khach: opt-in template failed'))
    }
    const traLoi = 'Dạ em đã ghi nhận! Em sẽ báo anh/chị khi có lịch khai giảng hoặc ưu đãi mới. Anh/chị nhắn "dừng" bất cứ lúc nào để ngừng nhận tin ạ.'
    await logIn(true, traLoi)
    await logOut(traLoi)
    return { xuLy: 'im-lang', cheDo, traLoi, tuLichDayDu: false }
  }

  // Check BEFORE stopping whether customer was in full ('day-du') nurture (Spec 4.3 #5 & 4.5).
  const tuLichDayDu = await dangTrongLichDayDu(d.gw, svc, x.senderId)
  // Customer engaged again: stop active nurture steps (Spec 4.5).
  await dungLichChamSoc(d.gw, svc, x.senderId, 'Khách nhắn lại')
  return { xuLy: 'bot', cheDo, tuLichDayDu }
}

function laCauBaoGia(traLoi: string | undefined): boolean {
  const text = (traLoi ?? '').trim()
  if (!text) return false
  return tachSoTienVnd(text).length > 0 || tachPhanTram(text).length > 0
}

export async function sauBot(
  d: KenhKhachDeps,
  x: {
    senderId: string
    hoTen: string
    tinNhan: string
    traLoi?: string
    sdt: string
    sanPham: string
    chiNhanh: string
    baiId: string | null
    biChan: boolean
    lyDoChan: string
    nguonKenh: string
    tuLichDayDu?: boolean
    svc?: string
    cauHinh?: TruyenThongCauHinh
    sanPhamCatalog?: readonly SanPhamTriThuc[]
  },
): Promise<{ hoSoMoi: boolean } | null> {
  const now = d.now?.() ?? Date.now()
  const svc = x.svc ?? (await d.bffToken())
  const cauHinh = x.cauHinh ?? (await docCauHinh(d.gw, svc, d.env))
  const cheDo: CheDoKenh = x.nguonKenh === 'sandbox-chat' ? 'sandbox' : cauHinh.che_do

  await damBaoHoiThoai(d.gw, svc, {
    senderId: x.senderId,
    hoTen: x.hoTen,
    baiId: x.baiId,
    sanPham: x.sanPham,
    chiNhanh: x.chiNhanh,
    cheDo,
  })
  await capNhatHoiThoai(d.gw, svc, x.senderId, {
    ...(x.hoTen.trim() ? { ho_ten: x.hoTen.trim().slice(0, 80) } : {}),
    ...(x.sanPham.trim() ? { san_pham: x.sanPham.trim().slice(0, 200) } : {}),
    ...(x.chiNhanh.trim() ? { chi_nhanh: x.chiNhanh.trim().slice(0, 80) } : {}),
    ...(x.baiId ? { bai_id: x.baiId } : {}),
  })

  const canNguoiLyDo = canGapNguoi(x.tinNhan)
  const lyDoBase = lyDoLapHoSo({
    canNguoi: Boolean(canNguoiLyDo),
    sdt: x.sdt,
    biChan: x.biChan,
    lyDoChan: x.lyDoChan,
  })
  const trimmedChan = x.biChan ? x.lyDoChan.trim() : ''
  const lyDo = lyDoBase && lyDoBase.lyDo === 'can-nguoi' && canNguoiLyDo
    ? {
        lyDo: 'can-nguoi' as const,
        moTa: trimmedChan ? `${canNguoiLyDo} (${trimmedChan})` : canNguoiLyDo,
      }
    : (lyDoBase ?? (x.tuLichDayDu
        ? { lyDo: 'cham-soc' as const, moTa: 'Khách đang chăm sóc nhắn lại' }
        : null))

  if (lyDo) {
    const hoSoDeps: HoSoDeps = {
      gw: d.gw,
      svc,
      cauHinh,
      startRequest: d.startRequest,
      log: d.log,
    }
    try {
      const created = await damBaoHoSo(hoSoDeps, {
        senderId: x.senderId,
        hoTen: x.hoTen,
        sdt: x.sdt,
        sanPham: x.sanPham,
        chiNhanh: x.chiNhanh,
        nhuCau: x.tinNhan.trim().slice(0, 500),
        nguonKenh: x.nguonKenh,
        baiId: x.baiId,
        lyDo,
      })
      return { hoSoMoi: created.moi }
    } catch (err) {
      // Spec 4.11: case creation failed -> keep safe bot reply, persist lyDoCanNguoi for next worker retry.
      d.log.warn({ err, senderId: x.senderId, lyDo: lyDo.lyDo }, 'kenh-khach: damBaoHoSo failed, queued for worker retry')
      await ghiChoThuLaiHoSo(d.gw, svc, x, lyDo.moTa, cheDo, now)
      return { hoSoMoi: false }
    }
  }

  if (cauHinh.bat_cham_soc !== false && !x.sdt.trim() && laCauBaoGia(x.traLoi)) {
    const [ht, holder] = await Promise.all([
      docHoiThoai(d.gw, svc, x.senderId),
      nguoiGiu(d.gw, svc, x.senderId, { now, log: d.log }),
    ])
    if (!ht?.tu_choi_cham_soc && !holder.coHoSoMo) {
      const sp = x.sanPhamCatalog?.length
        ? chonSanPhamPhuHop(x.sanPham || ht?.san_pham || '', x.sanPhamCatalog)[0] ?? null
        : null
      await taoLichChamSoc(d.gw, svc, x.senderId, '24h', {
        hoTen: x.hoTen || ht?.ho_ten,
        sanPham: x.sanPham || ht?.san_pham,
        sp,
        pageName: cauHinh.page_name,
        now,
        replace: false,
      })
    }
  }

  return null
}

async function ghiChoThuLaiHoSo(
  gw: GwFn,
  svc: string,
  x: { senderId: string; hoTen: string; sdt: string; sanPham: string; chiNhanh: string; tinNhan: string; baiId: string | null },
  moTa: string,
  cheDo: CheDoKenh,
  now: number,
): Promise<void> {
  const note = `${RETRY_HO_SO_PREFIX} ${moTa}`.slice(0, 500)
  const nowIso = new Date(now).toISOString()
  const rows = await gw(
    svc,
    `/data/khach_tu_kenh?sender_id=eq.${enc(x.senderId)}&order=tao_luc.desc&limit=1`,
  ).catch(() => []) as KhachTuKenhRow[]
  const latest = Array.isArray(rows) ? rows[0] ?? null : null
  if (latest && !latest.process_instance_id?.trim()) {
    await gw(svc, `/data/khach_tu_kenh?id=eq.${enc(latest.id)}`, {
      method: 'PATCH',
      body: {
        ...(x.sdt.trim() ? { sdt: x.sdt.trim() } : {}),
        ghi_chu_nho: note,
        lan_tuong_tac_cuoi: nowIso,
      },
    }).catch(() => null)
  } else {
    await gw(svc, '/data/khach_tu_kenh', {
      method: 'POST',
      body: {
        bai_id: x.baiId ?? latest?.bai_id ?? null,
        sender_id: x.senderId,
        ho_ten: x.hoTen.trim() || latest?.ho_ten?.trim() || 'Khách từ Facebook',
        sdt: x.sdt.trim() || latest?.sdt?.trim() || '',
        san_pham: x.sanPham.trim() || latest?.san_pham?.trim() || '',
        chi_nhanh: x.chiNhanh.trim() || latest?.chi_nhanh?.trim() || '',
        nhu_cau: x.tinNhan.trim().slice(0, 400),
        che_do: cheDo,
        quy_trinh: '',
        process_instance_id: null,
        giai_doan: 'cho-sdt',
        nguoi_phu_trach: '',
        ghi_chu_nho: note,
        lan_tuong_tac_cuoi: nowIso,
      },
    }).catch(() => null)
  }
}

// Echo of a message sent by staff from Facebook app / Business Suite: 30-min pause, no case creation (Spec 4.4).
export async function nhanTuAppFb(
  d: KenhKhachDeps,
  senderId: string,
  opts?: { text?: string; mid?: string; cheDo?: CheDoKenh; svc?: string },
): Promise<void> {
  const sid = senderId.trim()
  if (!sid) return
  const svc = opts?.svc ?? (await d.bffToken())
  const nowIso = new Date(d.now?.() ?? Date.now()).toISOString()
  const cheDo: CheDoKenh = opts?.cheDo ?? 'facebook'
  await damBaoHoiThoai(d.gw, svc, { senderId: sid, cheDo })
  await capNhatHoiThoai(d.gw, svc, sid, {
    nhan_tu_app_fb: true,
    nv_tra_loi_cuoi: nowIso,
  })
  if (opts?.text?.trim()) {
    await ghiTuongTac(d.gw, svc, {
      external_id: opts.mid ? `echo_${opts.mid}` : null,
      chieu: 'ra',
      che_do: cheDo,
      sender_id: sid,
      sender_name: 'Nhân viên (app Facebook)',
      noi_dung: opts.text.trim(),
    })
  }
}

// ---------------- Shared Flowable task & conversation helpers ----------------

function assertSender(raw: unknown): string {
  const s = String(raw ?? '').trim()
  if (!SENDER_RE.test(s)) throw new HttpError(400, 'Mã khách không hợp lệ')
  return s
}

function assertTaskId(raw: unknown): string {
  const s = String(raw ?? '').trim()
  if (!TASK_ID_RE.test(s)) throw new HttpError(400, 'Mã việc không hợp lệ')
  return s
}

function varsMap(vars: Array<{ name: string; value: unknown }> | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  for (const v of Array.isArray(vars) ? vars : []) {
    if (v?.name) out[v.name] = v.value == null ? '' : String(v.value)
  }
  return out
}

async function docIdentityLinks(gw: GwFn, svc: string, taskId: string): Promise<{ groups: string[]; users: string[] }> {
  const links = await gw(svc, `/workflow/runtime/tasks/${enc(taskId)}/identitylinks`).catch(() => []) as IdentityLink[] | null
  const list = Array.isArray(links) ? links : []
  const groups = [...new Set(list.filter((l) => l?.type === 'candidate' && l.group).map((l) => String(l.group)))]
  const users = [...new Set(list.filter((l) => l?.type === 'candidate' && l.user).map((l) => String(l.user)))]
  return { groups, users }
}

export async function coQuyenHoSoMo(
  gw: GwFn,
  svc: string,
  user: { username: string; roles: readonly string[] },
  hoSo: HoSoMo,
): Promise<boolean> {
  if (laQuanLy(user.roles)) return true
  if (hoSo.nguoiGiu === user.username || hoSo.nhom.some((g) => user.roles.includes(g))) return true
  if (hoSo.taskId) {
    const links = await docIdentityLinks(gw, svc, hoSo.taskId)
    if (links.users.includes(user.username) || links.groups.some((g) => user.roles.includes(g))) return true
  }
  return false
}

async function queryTasks(gw: GwFn, svc: string, body: Record<string, unknown>, max = 300): Promise<FlowableTaskBrief[]> {
  const out: FlowableTaskBrief[] = []
  for (let start = 0; start < max; start += 100) {
    const page = await gw(svc, '/workflow/query/tasks', {
      method: 'POST',
      body: { ...body, withoutCategory: true, includeProcessVariables: true, start, size: 100 },
    }).catch(() => ({ data: [] })) as { data?: FlowableTaskBrief[] } | null
    const data = Array.isArray(page?.data) ? page.data : []
    out.push(...data)
    if (data.length < 100) break
  }
  return out
}

async function docSenderTuProcess(
  gw: GwFn,
  svc: string,
  processInstanceId: string,
): Promise<{ senderId: string; baiId: string | null; hoTen: string; sanPham: string }> {
  const vars = await gw(svc, `/workflow/runtime/process-instances/${enc(processInstanceId)}/variables`)
    .catch(() => []) as Array<{ name: string; value: unknown }> | null
  const m = varsMap(Array.isArray(vars) ? vars : [])
  let senderId = (m.senderId ?? '').trim()
  let baiId = (m.baiId ?? '').trim() || null
  let hoTen = (m.hoTenKhach ?? '').trim()
  let sanPham = (m.sanPham ?? '').trim()
  if (!senderId) {
    const rows = await gw(
      svc,
      `/data/khach_tu_kenh?process_instance_id=eq.${enc(processInstanceId)}&limit=1`,
    ).catch(() => []) as KhachTuKenhRow[] | null
    const row = Array.isArray(rows) ? rows[0] ?? null : null
    if (row) {
      senderId = (row.sender_id ?? '').trim()
      baiId = baiId || row.bai_id || null
      hoTen = hoTen || (row.ho_ten ?? '').trim()
      sanPham = sanPham || (row.san_pham ?? '').trim()
    }
  }
  return { senderId, baiId, hoTen, sanPham }
}

async function docTinCuoiTheoSender(
  gw: GwFn,
  svc: string,
): Promise<{ last: Map<string, Pick<TuongTacFbRow, 'sender_id' | 'sender_name' | 'noi_dung' | 'chieu' | 'tao_luc'>>; firstName: Map<string, string> }> {
  const recent = await gw(
    svc,
    '/data/tuong_tac_fb?loai=eq.messenger&order=tao_luc.desc&limit=800&select=sender_id,sender_name,noi_dung,chieu,tao_luc',
  ).catch(() => []) as Array<Pick<TuongTacFbRow, 'sender_id' | 'sender_name' | 'noi_dung' | 'chieu' | 'tao_luc'>>
  const last = new Map<string, Pick<TuongTacFbRow, 'sender_id' | 'sender_name' | 'noi_dung' | 'chieu' | 'tao_luc'>>()
  const firstName = new Map<string, string>()
  for (const r of Array.isArray(recent) ? recent : []) {
    if (!r.sender_id || r.sender_id.startsWith('manual_')) continue
    if (!last.has(r.sender_id)) last.set(r.sender_id, r)
    if (r.chieu === 'vao' && r.sender_name && !firstName.has(r.sender_id)) firstName.set(r.sender_id, r.sender_name)
  }
  return { last, firstName }
}

const VN_ZONE = 'Asia/Ho_Chi_Minh'
const VN_DATE_TIME_PARTS = new Intl.DateTimeFormat('en-GB', {
  timeZone: VN_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function vnParts(ms: number): Record<string, string> {
  return Object.fromEntries(VN_DATE_TIME_PARTS.formatToParts(new Date(ms)).map((p) => [p.type, p.value]))
}

export function formatShortVnTime(iso: string | null | undefined, nowMs = Date.now()): string {
  const t = Date.parse(iso ?? '')
  if (!Number.isFinite(t)) return ''
  const p = vnParts(t)
  const nowP = vnParts(nowMs)
  const sameDay = p.year === nowP.year && p.month === nowP.month && p.day === nowP.day
  return sameDay ? `${p.hour}:${p.minute}` : `${p.day}/${p.month} ${p.hour}:${p.minute}`
}

const nurtureQueue = new Map<string, Promise<unknown>>()

export function serialNurture<T>(senderId: string, fn: () => Promise<T>): Promise<T> {
  const key = senderId.trim()
  if (!key) return fn()
  const prev = nurtureQueue.get(key) ?? Promise.resolve()
  const run = prev.then(fn)
  const tail = run.catch(() => undefined)
  nurtureQueue.set(key, tail)
  void tail.then(() => {
    if (nurtureQueue.get(key) === tail) nurtureQueue.delete(key)
  })
  return run
}

async function docLichChamSoc(gw: GwFn, svc: string, senderId: string): Promise<ChamSocBuocRow[]> {
  const rows = await gw(
    svc,
    `/data/cham_soc_buoc?sender_id=eq.${enc(senderId)}&order=tao_luc.desc,buoc.asc,gui_luc.asc&limit=30`,
  ).catch(() => []) as ChamSocBuocRow[] | null
  return Array.isArray(rows) ? rows : []
}

export type KetQuaChayBuoc = {
  quyetDinh: QuyetDinhBuoc | 'hoan' | 'loi' | 'bo-qua-trung'
  trangThai: ChamSocBuocRow['trang_thai']
  ketQua: string
}

export async function chayMotBuocChamSoc(
  d: KenhKhachDeps,
  ctx: {
    svc: string
    cauHinh: TruyenThongCauHinh
    live: boolean
    token: string
    pageId: string
    now: number
    nowIso: string
    precheckedHolder?: { coHoSoMo: boolean; nguoiGiu: string }
    strict?: boolean
  },
  step: ChamSocBuocRow,
): Promise<KetQuaChayBuoc> {
  const { svc, cauHinh, live, token, pageId, now, nowIso } = ctx

  // Re-read current step status right before any external side effect so duplicate/stopped steps never double-send.
  let freshRows: Array<Pick<ChamSocBuocRow, 'id' | 'trang_thai'>>
  try {
    const res = await d.gw(
      svc,
      `/data/cham_soc_buoc?id=eq.${enc(step.id)}&select=id,trang_thai`,
    ) as Array<Pick<ChamSocBuocRow, 'id' | 'trang_thai'>> | null
    freshRows = Array.isArray(res) ? res : []
  } catch (err) {
    d.log.warn({ err, stepId: step.id, senderId: step.sender_id }, 'kenh-khach: failed to re-read nurture step status, deferring')
    return {
      quyetDinh: 'hoan',
      trangThai: step.trang_thai,
      ketQua: 'Tạm hoãn do chưa kiểm tra được trạng thái bước chăm sóc',
    }
  }
  const current = freshRows.find((r) => r.id === step.id) ?? freshRows[0] ?? null
  if (!current || (current.trang_thai !== 'cho' && current.trang_thai !== 'tam-dung')) {
    return {
      quyetDinh: 'bo-qua-trung',
      trangThai: current?.trang_thai ?? 'bo-qua',
      ketQua: 'Bước chăm sóc đã được xử lý hoặc đã dừng trước đó.',
    }
  }
  const currentTrangThai = current.trang_thai

  let markThrew = false
  const mark = async (
    patch: Partial<ChamSocBuocRow>,
    markOpts?: { afterSend?: boolean; swallow?: boolean },
  ): Promise<{ ok: boolean; errorMsg?: string }> => {
    try {
      await d.gw(
        svc,
        `/data/cham_soc_buoc?id=eq.${enc(step.id)}&trang_thai=in.(cho,tam-dung)`,
        {
          method: 'PATCH',
          body: { ...patch, xu_ly_luc: nowIso },
        },
      )
      return { ok: true }
    } catch (err) {
      const safeErr = String((err as Error)?.message ?? 'Không cập nhật được trạng thái bước chăm sóc')
        .replace(/access_token=[^&\s]+/gi, 'access_token=***')
        .slice(0, 160)
      d.log.error(
        {
          err,
          stepId: step.id,
          senderId: step.sender_id,
          targetState: patch.trang_thai,
          afterSend: Boolean(markOpts?.afterSend),
        },
        markOpts?.afterSend
          ? 'kenh-khach: failed to persist nurture step status after external action already executed'
          : 'kenh-khach: failed to persist nurture step status',
      )
      if (ctx.strict && !markOpts?.swallow) {
        markThrew = true
        throw err
      }
      return { ok: false, errorMsg: safeErr }
    }
  }

  try {
    const [ht, holder, leads] = await Promise.all([
      docHoiThoai(d.gw, svc, step.sender_id),
      ctx.precheckedHolder
        ? Promise.resolve(ctx.precheckedHolder)
        : nguoiGiu(d.gw, svc, step.sender_id, { now, log: d.log }),
      d.gw(
        svc,
        `/data/khach_tu_kenh?sender_id=eq.${enc(step.sender_id)}&order=tao_luc.desc&limit=1&select=sdt,ho_ten,san_pham,chi_nhanh,bai_id`,
      ).catch(() => []) as Promise<Array<Pick<KhachTuKenhRow, 'sdt' | 'ho_ten' | 'san_pham' | 'chi_nhanh' | 'bai_id'>>>,
    ])
    if (holder.nguoiGiu === '?') {
      d.log.warn({ stepId: step.id, senderId: step.sender_id }, 'kenh-khach: Flowable unavailable while checking holder, deferring nurture step')
      return { quyetDinh: 'hoan', trangThai: currentTrangThai, ketQua: 'Tạm hoãn do chưa kiểm tra được trạng thái tư vấn viên' }
    }
    const lead = Array.isArray(leads) ? leads[0] : undefined
    const coSdt = Boolean(lead?.sdt?.trim())
    const loaiBuoc = loaiTuDb(step.loai)
    const decision = quyetDinhBuoc({
      buoc: { loai: loaiBuoc },
      khachNhanCuoi: ht?.khach_nhan_cuoi ?? null,
      dongYUuDai: Boolean(ht?.dong_y_uu_dai),
      coSdt,
      tuChoi: Boolean(ht?.tu_choi_cham_soc),
      coNguoiGiu: Boolean(holder.nguoiGiu),
      now,
    })

    const openCallCase = async (): Promise<KetQuaChayBuoc> => {
      await damBaoHoSo(
        { gw: d.gw, svc, cauHinh, startRequest: d.startRequest, log: d.log },
        {
          senderId: step.sender_id,
          hoTen: ht?.ho_ten || lead?.ho_ten || '',
          sdt: lead?.sdt || '',
          sanPham: ht?.san_pham || lead?.san_pham || '',
          chiNhanh: ht?.chi_nhanh || lead?.chi_nhanh || '',
          nhuCau: step.noi_dung || 'Đến hạn gọi điện chăm sóc khách hàng',
          nguonKenh: laSenderThat(step.sender_id) && cauHinh.che_do === 'facebook' ? 'messenger' : 'sandbox-chat',
          baiId: ht?.bai_id ?? lead?.bai_id ?? null,
          lyDo: { lyDo: 'cham-soc', moTa: 'Đến hạn gọi điện' },
        },
      )
      const marked = await mark({ trang_thai: 'da-gui', ket_qua: 'lap-ho-so' }, { afterSend: true })
      if (!marked.ok) {
        return {
          quyetDinh: 'loi',
          trangThai: currentTrangThai,
          ketQua: `Đã lập hồ sơ gọi điện nhưng chưa lưu được trạng thái bước (${marked.errorMsg})`,
        }
      }
      return { quyetDinh: 'lap-ho-so-goi', trangThai: 'da-gui', ketQua: 'lap-ho-so' }
    }

    if (decision === 'tam-dung') {
      const ketQua = 'Đang có tư vấn viên phụ trách'
      const marked = await mark({ trang_thai: 'tam-dung', ket_qua: ketQua })
      if (!marked.ok) {
        return { quyetDinh: 'loi', trangThai: currentTrangThai, ketQua: `Không lưu được trạng thái bước chăm sóc (${marked.errorMsg})` }
      }
      return { quyetDinh: decision, trangThai: 'tam-dung', ketQua }
    }
    if (decision === 'bo-qua') {
      const lyDoBoQua = ht?.tu_choi_cham_soc
        ? 'Khách đã từ chối nhận tin chăm sóc'
        : loaiBuoc === 'goi-dien'
          ? 'Khách chưa để lại số điện thoại'
          : 'Ngoài cửa sổ 24 giờ và không có mã đồng ý / số điện thoại'
      const marked = await mark({ trang_thai: 'bo-qua', ket_qua: lyDoBoQua })
      if (!marked.ok) {
        return { quyetDinh: 'loi', trangThai: currentTrangThai, ketQua: `Không lưu được trạng thái bước chăm sóc (${marked.errorMsg})` }
      }
      return { quyetDinh: decision, trangThai: 'bo-qua', ketQua: lyDoBoQua }
    }
    if (decision === 'lap-ho-so-goi') {
      return await openCallCase()
    }
    if (decision === 'gui-token') {
      const optInToken = ht?.uu_dai_token?.trim() || ''
      if (!optInToken) {
        if (coSdt) {
          return await openCallCase()
        }
        const ketQua = 'Chưa có mã đồng ý nhận ưu đãi từ Facebook'
        const marked = await mark({ trang_thai: 'bo-qua', ket_qua: ketQua })
        if (!marked.ok) {
          return { quyetDinh: 'loi', trangThai: currentTrangThai, ketQua: `Không lưu được trạng thái bước chăm sóc (${marked.errorMsg})` }
        }
        return { quyetDinh: 'bo-qua', trangThai: 'bo-qua', ketQua }
      }
      const real = live && laSenderThat(step.sender_id)
      if (real) {
        await guiTinUuDaiDaDongY(pageId, optInToken, step.noi_dung, token, d.fetchFn)
      }
      await ghiTuongTac(d.gw, svc, {
        bai_id: ht?.bai_id ?? lead?.bai_id ?? null,
        external_id: `cs_${step.id}`,
        chieu: 'ra',
        che_do: real ? 'facebook' : 'sandbox',
        sender_id: step.sender_id,
        sender_name: 'Chăm sóc tự động',
        noi_dung: step.noi_dung,
      })
      const ketQua = 'Đã gửi tin ưu đãi (khách đã đồng ý)'
      const marked = await mark({ trang_thai: 'da-gui', ket_qua: ketQua }, { afterSend: true })
      if (!marked.ok) {
        return {
          quyetDinh: 'loi',
          trangThai: currentTrangThai,
          ketQua: `Đã gửi tin nhưng chưa lưu được trạng thái bước (${marked.errorMsg})`,
        }
      }
      return { quyetDinh: decision, trangThai: 'da-gui', ketQua }
    }

    // decision === 'gui'
    const real = live && laSenderThat(step.sender_id)
    if (real) {
      const isUuDaiStep = loaiBuoc === 'uu-dai' || step.buoc === 2
      await guiTinMessenger(pageId, step.sender_id, step.noi_dung, token, d.fetchFn, {
        quickReplies: isUuDaiStep && cauHinh.bat_quick_replies !== false ? NUT_UU_DAI : undefined,
      })
    }
    await ghiTuongTac(d.gw, svc, {
      bai_id: ht?.bai_id ?? lead?.bai_id ?? null,
      external_id: `cs_${step.id}`,
      chieu: 'ra',
      che_do: real ? 'facebook' : 'sandbox',
      sender_id: step.sender_id,
      sender_name: 'Chăm sóc tự động',
      noi_dung: step.noi_dung,
    })
    const ketQua = 'Đã gửi trong 24 giờ'
    const marked = await mark({ trang_thai: 'da-gui', ket_qua: ketQua }, { afterSend: true })
    if (!marked.ok) {
      return {
        quyetDinh: 'loi',
        trangThai: currentTrangThai,
        ketQua: `Đã gửi tin nhưng chưa lưu được trạng thái bước (${marked.errorMsg})`,
      }
    }
    return { quyetDinh: decision, trangThai: 'da-gui', ketQua }
  } catch (err) {
    if (ctx.strict && markThrew) throw err
    d.log.warn({ err, stepId: step.id, senderId: step.sender_id }, 'kenh-khach: nurture step failed')
    const ketQua = String((err as Error)?.message ?? 'Lỗi xử lý bước chăm sóc')
      .replace(/access_token=[^&\s]+/gi, 'access_token=***')
      .slice(0, 200)
    const marked = await mark({ trang_thai: 'loi', ket_qua: ketQua }, { swallow: true })
    return { quyetDinh: 'loi', trangThai: marked.ok ? 'loi' : currentTrangThai, ketQua }
  }
}

// ---------------- Worker tick (60s): unclaim silent holders, retry failed cases, run due nurture ----------------

export async function chayWorkerKenhKhach(
  d: KenhKhachDeps,
  traVeAlerts: TraVeAlert[] = [],
): Promise<void> {
  const now = d.now?.() ?? Date.now()
  const nowIso = new Date(now).toISOString()
  const svc = await d.bffToken()
  const cauHinh = await docCauHinh(d.gw, svc, d.env)
  if (cauHinh.bat_kenh_khach === false) return

  // Prune expired hand-back alerts
  for (let i = traVeAlerts.length - 1; i >= 0; i--) {
    if (now - Date.parse(traVeAlerts[i].luc) > TRA_VE_ALERT_TTL_MS) traVeAlerts.splice(i, 1)
  }

  // 1) Unclaim silent holders (Spec 4.4)
  const phut = cauHinh.phut_tu_tra_ve ?? 30
  const openTasks = cauHinh.quy_trinh_khach
    ? await queryTasks(d.gw, svc, { processDefinitionKey: cauHinh.quy_trinh_khach })
    : []
  for (const task of openTasks) {
    const holder = (task.assignee ?? '').trim()
    if (!holder) continue
    try {
      const vm = varsMap(task.variables)
      let senderId = (vm.senderId ?? '').trim()
      if (!senderId) {
        const info = await docSenderTuProcess(d.gw, svc, task.processInstanceId)
        senderId = info.senderId
      }
      if (!senderId) continue
      const ht = await docHoiThoai(d.gw, svc, senderId)
      if (!hetHanGiu({ khachNhanCuoi: ht?.khach_nhan_cuoi, nvTraLoiCuoi: ht?.nv_tra_loi_cuoi, phut, now })) continue
      const { groups } = await docIdentityLinks(d.gw, svc, task.id)
      await boNhan(d.gw, svc, task.id, senderId)
      traVeAlerts.unshift({
        taskId: task.id,
        senderId,
        hoTen: ht?.ho_ten || vm.hoTenKhach || 'Khách Messenger',
        nguoiCu: holder,
        nhom: groups,
        phut,
        luc: nowIso,
      })
      if (traVeAlerts.length > MAX_TRA_VE_ALERTS) traVeAlerts.length = MAX_TRA_VE_ALERTS
      d.log.info({ taskId: task.id, senderId, holder, phut }, 'kenh-khach: unclaimed silent holder')
    } catch (err) {
      d.log.warn({ err, taskId: task.id, holder }, 'kenh-khach: failed to unclaim silent holder')
      continue
    }
  }

  // 2) Retry failed case creations (Spec 4.11)
  const retryRows = await d.gw(
    svc,
    `/data/khach_tu_kenh?process_instance_id=is.null&ghi_chu_nho=like.${enc(`*${RETRY_HO_SO_PREFIX}*`)}&order=tao_luc.asc&limit=10`,
  ).catch(() => []) as KhachTuKenhRow[] | null
  for (const row of Array.isArray(retryRows) ? retryRows : []) {
    if (!row.sender_id) continue
    const moTa = (row.ghi_chu_nho ?? '').replace(RETRY_HO_SO_PREFIX, '').trim() || 'Cần tư vấn viên hỗ trợ'
    try {
      const created = await damBaoHoSo(
        { gw: d.gw, svc, cauHinh, startRequest: d.startRequest, log: d.log },
        {
          senderId: row.sender_id,
          hoTen: row.ho_ten || '',
          sdt: row.sdt || '',
          sanPham: row.san_pham || '',
          chiNhanh: row.chi_nhanh || '',
          nhuCau: row.nhu_cau || moTa,
          nguonKenh: row.che_do === 'facebook' ? 'messenger' : 'sandbox-chat',
          baiId: row.bai_id ?? null,
          lyDo: { lyDo: 'can-nguoi', moTa },
        },
      )
      const cleanNote = moTa.slice(0, 500)
      if (row.id) {
        await d.gw(svc, `/data/khach_tu_kenh?id=eq.${enc(row.id)}`, {
          method: 'PATCH',
          body: { ghi_chu_nho: cleanNote },
        }).catch(() => null)
      }
      if (created.hoSo.khachId && created.hoSo.khachId !== row.id) {
        await d.gw(svc, `/data/khach_tu_kenh?id=eq.${enc(created.hoSo.khachId)}`, {
          method: 'PATCH',
          body: { ghi_chu_nho: cleanNote },
        }).catch(() => null)
      }
    } catch (err) {
      d.log.warn({ err, senderId: row.sender_id }, 'kenh-khach: retry damBaoHoSo still failing')
    }
  }

  // 3) Run due nurture steps (Spec 4.5: 24h rule, token opt-in, call step opens Flowable case)
  if (cauHinh.bat_cham_soc !== false) {
    const token = d.env.FB_PAGE_ACCESS_TOKEN?.trim() || ''
    const pageId = cauHinh.page_id.trim() || d.env.FB_PAGE_ID?.trim() || ''
    const live = cauHinh.che_do === 'facebook' && Boolean(token && pageId)

    const due = await d.gw(
      svc,
      `/data/cham_soc_buoc?trang_thai=eq.cho&gui_luc=lte.${enc(nowIso)}&order=gui_luc.asc&limit=20`,
    ).catch(() => []) as ChamSocBuocRow[] | null

    for (const step of Array.isArray(due) ? due : []) {
      await serialNurture(step.sender_id, async () => {
        await chayMotBuocChamSoc(d, { svc, cauHinh, live, token, pageId, now, nowIso }, step)
      })
    }
  }
}

// ---------------- Fastify Routes ----------------

export function kenhKhachRoutes(app: FastifyInstance, d: KenhKhachDeps): void {
  const { gw, bffToken, env, fetchFn } = d
  const traVeAlerts: TraVeAlert[] = []

  const tenNguoi = (req: FastifyRequest): string => req.user.name || req.user.username

  const loadEnabled = async (svc: string) => {
    const cauHinh = await docCauHinh(gw, svc, env)
    if (cauHinh.bat_kenh_khach === false) {
      throw new HttpError(403, 'Kênh khách hàng đang tắt')
    }
    const token = env.FB_PAGE_ACCESS_TOKEN?.trim() || ''
    const pageId = cauHinh.page_id.trim() || env.FB_PAGE_ID?.trim() || ''
    return { cauHinh, token, pageId, live: cauHinh.che_do === 'facebook' && Boolean(token && pageId) }
  }

  const assertHoiThoaiAccess = async (
    req: FastifyRequest,
    svc: string,
    cauHinh: TruyenThongCauHinh,
  ): Promise<{ isManager: boolean; nhomTuVan: Set<string> }> => {
    const isManager = laQuanLy(req.user.roles)
    const nhomTuVan = await docNhomTuVan(d, svc, cauHinh)
    const isConsultant = req.user.roles.some((r) => nhomTuVan.has(r))
    if (!isManager && !isConsultant) {
      throw new HttpError(403, 'Bạn không thuộc nhóm tư vấn hoặc quản lý để xem hội thoại khách hàng')
    }
    return { isManager, nhomTuVan }
  }

  const readIntakeTask = async (svc: string, taskId: string, cauHinh: TruyenThongCauHinh): Promise<FlowableTaskBrief> => {
    const task = await gw(svc, `/workflow/runtime/tasks/${enc(taskId)}`).catch((err) => {
      if (upstreamStatusOf(err) === 404) throw new HttpError(404, 'Việc này đã được xử lý hoặc không còn chờ tư vấn')
      throw err
    }) as FlowableTaskBrief | null
    if (!task?.id) throw new HttpError(404, 'Việc này đã được xử lý hoặc không còn chờ tư vấn')
    const procKey = keyOf(task.processDefinitionId)
    if (!cauHinh.quy_trinh_khach || !procKey || procKey !== cauHinh.quy_trinh_khach) {
      throw new HttpError(400, 'Việc này không thuộc quy trình tiếp nhận khách hàng')
    }
    return task
  }

  const hoSoDepsOf = (svc: string, cauHinh: TruyenThongCauHinh): HoSoDeps => ({
    gw,
    svc,
    cauHinh,
    startRequest: d.startRequest,
    log: d.log,
  })

  // Briefly poll Flowable after starting a case so async ai-screen external-worker finishes before claim/reassign.
  const choTaskSanSang = async (svc: string, senderId: string, initial: HoSoMo): Promise<HoSoMo> => {
    if (initial.taskId) return initial
    const maxRetries = d.pollAttempts ?? 8
    const delayMs = d.pollDelayMs ?? 300
    let current = initial
    for (let i = 0; i < maxRetries; i++) {
      if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs))
      const polled = await timHoSoMo(gw, svc, senderId)
      if (polled?.taskId) return polled
      if (polled) current = polled
    }
    return current
  }

  // 1) GET /api/truyen-thong/hoi-thoai
  app.get('/api/truyen-thong/hoi-thoai', async (req: FastifyRequest) => {
    const svc = await bffToken()
    const { cauHinh } = await loadEnabled(svc)
    const { isManager } = await assertHoiThoaiAccess(req, svc, cauHinh)
    const me = req.user.username

    const now = d.now?.() ?? Date.now()
    const [openTasks, msgInfo, htRows, khachRows, chamSocRows, danhSachTuVan] = await Promise.all([
      cauHinh.quy_trinh_khach
        ? queryTasks(gw, svc, { processDefinitionKey: cauHinh.quy_trinh_khach, sort: 'createTime', order: 'desc' })
        : Promise.resolve([]),
      docTinCuoiTheoSender(gw, svc),
      gw(svc, '/data/hoi_thoai?order=cap_nhat_luc.desc&limit=300').catch(() => []) as Promise<HoiThoaiRow[]>,
      gw(svc, '/data/khach_tu_kenh?order=tao_luc.desc&limit=300').catch(() => []) as Promise<KhachTuKenhRow[]>,
      gw(
        svc,
        '/data/cham_soc_buoc?trang_thai=in.(cho,tam-dung)&select=sender_id,tieu_de,gui_luc,trang_thai&order=gui_luc.asc&limit=2000',
      ).catch(() => []) as Promise<Array<Pick<ChamSocBuocRow, 'sender_id' | 'tieu_de' | 'gui_luc' | 'trang_thai'>>>,
      docDanhSachTuVan(d, svc, cauHinh),
    ])

    const htBySender = new Map<string, HoiThoaiRow>()
    for (const r of Array.isArray(htRows) ? htRows : []) if (r.sender_id) htBySender.set(r.sender_id, r)

    const khachBySender = new Map<string, KhachTuKenhRow>()
    const khachByPid = new Map<string, KhachTuKenhRow>()
    for (const k of Array.isArray(khachRows) ? khachRows : []) {
      if (k.sender_id && !khachBySender.has(k.sender_id)) khachBySender.set(k.sender_id, k)
      if (k.process_instance_id && !khachByPid.has(k.process_instance_id)) khachByPid.set(k.process_instance_id, k)
    }

    const nextChamSocBySender = new Map<string, Pick<ChamSocBuocRow, 'sender_id' | 'tieu_de' | 'gui_luc' | 'trang_thai'>>()
    for (const c of Array.isArray(chamSocRows) ? chamSocRows : []) {
      if (!c.sender_id) continue
      if (c.trang_thai && c.trang_thai !== 'cho' && c.trang_thai !== 'tam-dung') continue
      const prev = nextChamSocBySender.get(c.sender_id)
      if (!prev) {
        nextChamSocBySender.set(c.sender_id, c)
        continue
      }
      const prevIsCho = prev.trang_thai !== 'tam-dung'
      const curIsCho = c.trang_thai !== 'tam-dung'
      if (curIsCho && !prevIsCho) {
        nextChamSocBySender.set(c.sender_id, c)
      } else if (curIsCho === prevIsCho) {
        const prevMs = Date.parse(prev.gui_luc ?? '')
        const curMs = Date.parse(c.gui_luc ?? '')
        if (Number.isFinite(curMs) && (!Number.isFinite(prevMs) || curMs < prevMs)) {
          nextChamSocBySender.set(c.sender_id, c)
        }
      }
    }

    type OpenTaskMeta = {
      task: FlowableTaskBrief
      vars: Record<string, string>
      groups: string[]
      users: string[]
    }
    const openBySender = new Map<string, OpenTaskMeta>()
    const linkResults = await Promise.all(openTasks.map((t) => docIdentityLinks(gw, svc, t.id)))
    for (let i = 0; i < openTasks.length; i++) {
      const task = openTasks[i]
      const vars = varsMap(task.variables)
      const sid = (vars.senderId || khachByPid.get(task.processInstanceId)?.sender_id || '').trim()
      if (!sid || openBySender.has(sid)) continue
      openBySender.set(sid, { task, vars, groups: linkResults[i].groups, users: linkResults[i].users })
    }

    const allSenders = new Set<string>([
      ...openBySender.keys(),
      ...htBySender.keys(),
      ...msgInfo.last.keys(),
      ...nextChamSocBySender.keys(),
    ])

    const choNguoi: HoiThoaiListRow[] = []
    const dangTuVan: HoiThoaiListRow[] = []
    const chamSoc: HoiThoaiListRow[] = []
    const tuDong: HoiThoaiListRow[] = []

    for (const senderId of allSenders) {
      if (!senderId || senderId.startsWith('manual_')) continue
      const open = openBySender.get(senderId)
      if (open && !isManager) {
        const holder = (open.task.assignee ?? '').trim()
        const canSee = holder === me
          || open.users.includes(me)
          || open.groups.some((g) => req.user.roles.includes(g))
        if (!canSee) continue
      }

      const ht = htBySender.get(senderId)
      const kh = khachBySender.get(senderId)
      const m = msgInfo.last.get(senderId)
      const nguoiGiuStr = (open?.task.assignee ?? '').trim()
      const row: HoiThoaiListRow = {
        senderId,
        hoTen: open?.vars.hoTenKhach || ht?.ho_ten || kh?.ho_ten || msgInfo.firstName.get(senderId) || 'Khách Messenger',
        sanPham: open?.vars.sanPham || ht?.san_pham || kh?.san_pham || '',
        chiNhanh: open?.vars.chiNhanh || ht?.chi_nhanh || kh?.chi_nhanh || '',
        lyDo: open?.vars.lyDoCanNguoi || kh?.ghi_chu_nho || '',
        tinCuoi: String(m?.noi_dung ?? '').slice(0, 160),
        tinCuoiLuc: m?.tao_luc ?? ht?.cap_nhat_luc ?? kh?.lan_tuong_tac_cuoi ?? open?.task.createTime ?? null,
        choTu: open?.task.createTime ?? null,
        nguoiGiu: nguoiGiuStr,
        taskId: open?.task.id ?? null,
        processInstanceId: open?.task.processInstanceId ?? null,
        nhom: open?.groups ?? [],
        sdt: open?.vars.sdt || kh?.sdt || '',
      }

      const nextStep = nextChamSocBySender.get(senderId)
      if (open) {
        if (nguoiGiuStr) dangTuVan.push(row)
        else choNguoi.push(row)
      } else if (nextStep) {
        const title = (nextStep.tieu_de ?? '').trim() || 'Chăm sóc tự động'
        if (nextStep.trang_thai === 'tam-dung') {
          row.lyDo = `Tạm dừng: ${title}`
        } else {
          const when = formatShortVnTime(nextStep.gui_luc, now)
          row.lyDo = when ? `Bước tiếp: ${title} · ${when}` : `Bước tiếp: ${title}`
        }
        chamSoc.push(row)
      } else {
        tuDong.push(row)
      }
    }

    const byTimeDesc = (a: HoiThoaiListRow, b: HoiThoaiListRow) =>
      (Date.parse(b.tinCuoiLuc ?? '') || 0) - (Date.parse(a.tinCuoiLuc ?? '') || 0)
    const byWaitAsc = (a: HoiThoaiListRow, b: HoiThoaiListRow) =>
      (Date.parse(a.choTu ?? '') || 0) - (Date.parse(b.choTu ?? '') || 0)

    choNguoi.sort(byWaitAsc)
    dangTuVan.sort(byTimeDesc)
    chamSoc.sort(byTimeDesc)
    tuDong.sort(byTimeDesc)

    return {
      laQuanLy: isManager,
      toi: me,
      nhom: { choNguoi, dangTuVan, chamSoc, tuDong },
      danhSachTuVan,
    }
  })

  // 2) GET /api/truyen-thong/hoi-thoai/:senderId
  app.get('/api/truyen-thong/hoi-thoai/:senderId', async (req: FastifyRequest) => {
    const senderId = assertSender((req.params as { senderId?: string }).senderId)
    const svc = await bffToken()
    const { cauHinh } = await loadEnabled(svc)
    const { isManager } = await assertHoiThoaiAccess(req, svc, cauHinh)
    const me = req.user.username

    const [hoSo, ht, rawMsgs, khachList, lich] = await Promise.all([
      timHoSoMo(gw, svc, senderId),
      docHoiThoai(gw, svc, senderId),
      gw(svc, `/data/tuong_tac_fb?sender_id=eq.${enc(senderId)}&loai=eq.messenger&order=tao_luc.desc&limit=100`).catch(() => []) as Promise<TuongTacFbRow[]>,
      gw(svc, `/data/khach_tu_kenh?sender_id=eq.${enc(senderId)}&order=tao_luc.desc&limit=1`).catch(() => []) as Promise<KhachTuKenhRow[]>,
      docLichChamSoc(gw, svc, senderId),
    ])

    if (hoSo && !(await coQuyenHoSoMo(gw, svc, req.user, hoSo))) {
      throw new HttpError(403, 'Hội thoại này thuộc nhóm tư vấn khác')
    }

    const messages = [...(Array.isArray(rawMsgs) ? rawMsgs : [])].reverse()
    const khach = Array.isArray(khachList) ? khachList[0] ?? null : null
    if (!ht && !khach && !hoSo && !messages.length) {
      throw new HttpError(404, 'Không tìm thấy cuộc trò chuyện')
    }

    let choTu: string | null = null
    let lyDo = khach?.ghi_chu_nho ?? ''
    if (hoSo) {
      const [taskDetail, pVars] = await Promise.all([
        hoSo.taskId
          ? gw(svc, `/workflow/runtime/tasks/${enc(hoSo.taskId)}`).catch(() => null) as Promise<FlowableTaskBrief | null>
          : Promise.resolve(null),
        gw(svc, `/workflow/runtime/process-instances/${enc(hoSo.processInstanceId)}/variables`)
          .catch(() => []) as Promise<Array<{ name: string; value: unknown }>>,
      ])
      choTu = taskDetail?.createTime ?? null
      const vm = varsMap(Array.isArray(pVars) ? pVars : [])
      if (vm.lyDoCanNguoi) lyDo = vm.lyDoCanNguoi
    }

    const lastMsg = messages[messages.length - 1]
    const firstIn = [...messages].reverse().find((m) => m.chieu === 'vao' && m.sender_name)
    const row: HoiThoaiListRow = {
      senderId,
      hoTen: ht?.ho_ten || khach?.ho_ten || firstIn?.sender_name || 'Khách Messenger',
      sanPham: ht?.san_pham || khach?.san_pham || '',
      chiNhanh: ht?.chi_nhanh || khach?.chi_nhanh || '',
      lyDo,
      tinCuoi: String(lastMsg?.noi_dung ?? '').slice(0, 160),
      tinCuoiLuc: lastMsg?.tao_luc ?? ht?.cap_nhat_luc ?? khach?.lan_tuong_tac_cuoi ?? null,
      choTu,
      nguoiGiu: hoSo?.nguoiGiu ?? '',
      taskId: hoSo?.taskId ?? null,
      processInstanceId: hoSo?.processInstanceId ?? null,
      nhom: hoSo?.nhom ?? [],
      sdt: khach?.sdt ?? '',
    }

    return {
      row,
      messages,
      khach,
      lich: Array.isArray(lich) ? lich : [],
      laQuanLy: isManager,
      toi: me,
    }
  })

  // 3) POST /api/truyen-thong/hoi-thoai/:senderId/nhan
  app.post('/api/truyen-thong/hoi-thoai/:senderId/nhan', async (req: FastifyRequest) => {
    const senderId = assertSender((req.params as { senderId?: string }).senderId)
    const svc = await bffToken()
    const { cauHinh } = await loadEnabled(svc)
    const { isManager } = await assertHoiThoaiAccess(req, svc, cauHinh)
    const me = req.user.username

    const existing = await timHoSoMo(gw, svc, senderId)
    if (existing) {
      if (existing.nguoiGiu && existing.nguoiGiu !== me) {
        throw new HttpError(409, `${existing.nguoiGiu} vừa nhận khách này`)
      }
      if (existing.taskId && !(await coQuyenHoSoMo(gw, svc, req.user, existing))) {
        throw new HttpError(403, 'Khách này thuộc nhóm tư vấn khác')
      }
    }

    const [ht, khachRows] = await Promise.all([
      docHoiThoai(gw, svc, senderId),
      gw(svc, `/data/khach_tu_kenh?sender_id=eq.${enc(senderId)}&order=tao_luc.desc&limit=1`).catch(() => []) as Promise<KhachTuKenhRow[]>,
    ])
    const kh = Array.isArray(khachRows) ? khachRows[0] ?? null : null
    const ensured = await damBaoHoSo(hoSoDepsOf(svc, cauHinh), {
      senderId,
      hoTen: ht?.ho_ten || kh?.ho_ten || '',
      sdt: kh?.sdt || '',
      sanPham: ht?.san_pham || kh?.san_pham || '',
      chiNhanh: ht?.chi_nhanh || kh?.chi_nhanh || '',
      nhuCau: kh?.nhu_cau || 'Nhân viên chủ động nhận khách',
      nguonKenh: laSenderThat(senderId) && cauHinh.che_do === 'facebook' ? 'messenger' : 'sandbox-chat',
      baiId: ht?.bai_id ?? kh?.bai_id ?? null,
      lyDo: { lyDo: 'nhan-vien-nhan', moTa: `${tenNguoi(req)} chủ động nhận khách` },
    })

    const resolved = await choTaskSanSang(svc, senderId, ensured.hoSo)
    if (!resolved.taskId) {
      throw new HttpError(409, 'Hồ sơ vừa được lập, vui lòng thử lại sau vài giây')
    }
    if (!ensured.moi && !isManager && !(await coQuyenHoSoMo(gw, svc, req.user, resolved))) {
      throw new HttpError(403, 'Khách này thuộc nhóm tư vấn khác')
    }
    const claimed = await nhanViec(gw, svc, resolved.taskId, me, senderId)
    if (claimed === 'da-co-nguoi') {
      const latest = await gw(svc, `/workflow/runtime/tasks/${enc(resolved.taskId)}`).catch(() => null) as { assignee?: string | null } | null
      throw new HttpError(409, latest?.assignee ? `${latest.assignee} vừa nhận khách này` : 'Khách này đã có người nhận')
    }
    await dungLichChamSoc(gw, svc, senderId, 'Tư vấn viên đã nhận khách')
    return {
      ok: true,
      taskId: resolved.taskId,
      processInstanceId: resolved.processInstanceId,
      nguoiGiu: me,
    }
  })

  // 4) POST /api/truyen-thong/hoi-thoai/:senderId/giao (manager only)
  app.post('/api/truyen-thong/hoi-thoai/:senderId/giao', async (req: FastifyRequest) => {
    const senderId = assertSender((req.params as { senderId?: string }).senderId)
    if (!laQuanLy(req.user.roles)) {
      throw new HttpError(403, 'Chỉ quản lý mới được giao lại khách cho nhân viên khác')
    }
    const toUser = String((req.body as { toUser?: unknown } | null)?.toUser ?? '').trim().slice(0, 80)
    if (!toUser) throw new HttpError(400, 'Vui lòng chọn nhân viên được giao')

    const svc = await bffToken()
    const { cauHinh } = await loadEnabled(svc)
    let hoSo = await timHoSoMo(gw, svc, senderId)
    if (!hoSo) {
      const [ht, khachRows] = await Promise.all([
        docHoiThoai(gw, svc, senderId),
        gw(svc, `/data/khach_tu_kenh?sender_id=eq.${enc(senderId)}&order=tao_luc.desc&limit=1`).catch(() => []) as Promise<KhachTuKenhRow[]>,
      ])
      const kh = Array.isArray(khachRows) ? khachRows[0] ?? null : null
      const ensured = await damBaoHoSo(hoSoDepsOf(svc, cauHinh), {
        senderId,
        hoTen: ht?.ho_ten || kh?.ho_ten || '',
        sdt: kh?.sdt || '',
        sanPham: ht?.san_pham || kh?.san_pham || '',
        chiNhanh: ht?.chi_nhanh || kh?.chi_nhanh || '',
        nhuCau: kh?.nhu_cau || `Quản lý giao khách cho ${toUser}`,
        nguonKenh: laSenderThat(senderId) && cauHinh.che_do === 'facebook' ? 'messenger' : 'sandbox-chat',
        baiId: ht?.bai_id ?? kh?.bai_id ?? null,
        lyDo: { lyDo: 'nhan-vien-nhan', moTa: `${tenNguoi(req)} giao khách cho ${toUser}` },
      })
      hoSo = ensured.hoSo
    }
    hoSo = await choTaskSanSang(svc, senderId, hoSo)
    if (!hoSo.taskId) {
      throw new HttpError(409, 'Hồ sơ chưa tới bước tiếp khách để giao lại')
    }
    await giaoLai(gw, svc, hoSo.taskId, toUser, senderId)
    await dungLichChamSoc(gw, svc, senderId, `Đã giao cho ${toUser}`)
    return {
      ok: true,
      taskId: hoSo.taskId,
      processInstanceId: hoSo.processInstanceId,
      nguoiGiu: toUser,
    }
  })

  // 5) POST /api/truyen-thong/hoi-thoai/:senderId/goi-y (EKG-grounded reply draft for consultant)
  app.post('/api/truyen-thong/hoi-thoai/:senderId/goi-y', async (req: FastifyRequest) => {
    const senderId = assertSender((req.params as { senderId?: string }).senderId)
    const svc = await bffToken()
    const { cauHinh } = await loadEnabled(svc)
    const { isManager } = await assertHoiThoaiAccess(req, svc, cauHinh)

    if (!isManager) {
      const hoSo = await timHoSoMo(gw, svc, senderId)
      if (hoSo && !(await coQuyenHoSoMo(gw, svc, req.user, hoSo))) {
        throw new HttpError(403, 'Hội thoại này thuộc nhóm tư vấn khác')
      }
    }

    const [ht, turns, nguon, quyChe] = await Promise.all([
      docHoiThoai(gw, svc, senderId),
      gw(svc, `/data/tuong_tac_fb?sender_id=eq.${enc(senderId)}&loai=eq.messenger&order=tao_luc.desc&limit=12`).catch(() => []) as Promise<TuongTacFbRow[]>,
      docSanPhamTuEkg(gw, svc, cauHinh.nguon_slug),
      docQuyCheTruyenThong(gw, svc, cauHinh.quy_che_ma),
    ])
    const history = [...(Array.isArray(turns) ? turns : [])].reverse()
    const goiY = await soanGoiYTraLoi({
      cauHinh,
      ht,
      history,
      sanPham: nguon.items,
      quyChe,
      env,
      fetchFn,
    })
    return { goiY }
  })

  // 5b) GET /api/truyen-thong/hoi-thoai/:senderId/ho-tro (Spec 4.7 consultant support panel; Spec 4.8 fail-closed)
  app.get('/api/truyen-thong/hoi-thoai/:senderId/ho-tro', async (req: FastifyRequest) => {
    const senderId = assertSender((req.params as { senderId?: string }).senderId)
    const svc = await bffToken()
    const { cauHinh } = await loadEnabled(svc)
    const { isManager } = await assertHoiThoaiAccess(req, svc, cauHinh)

    const hoSo = await timHoSoMo(gw, svc, senderId)
    if (!isManager && hoSo && !(await coQuyenHoSoMo(gw, svc, req.user, hoSo))) {
      throw new HttpError(403, 'Hội thoại này thuộc nhóm tư vấn khác')
    }

    return hoTro(d, senderId, { svc, cauHinh, hoSo })
  })

  // 5c) POST /api/truyen-thong/hoi-thoai/:senderId/cham-soc/chay-ngay (run earliest pending nurture step now)
  app.post('/api/truyen-thong/hoi-thoai/:senderId/cham-soc/chay-ngay', async (req: FastifyRequest) => {
    const senderId = assertSender((req.params as { senderId?: string }).senderId)
    const svc = await bffToken()
    const { cauHinh, live, token, pageId } = await loadEnabled(svc)
    const { isManager } = await assertHoiThoaiAccess(req, svc, cauHinh)
    if (cauHinh.bat_cham_soc === false) {
      throw new HttpError(403, 'Chăm sóc tự động đang tắt trong Cài đặt.')
    }

    return serialNurture(senderId, async () => {
      const open = await timHoSoMo(gw, svc, senderId)
      if (!isManager && open && !(await coQuyenHoSoMo(gw, svc, req.user, open))) {
        throw new HttpError(403, 'Hội thoại này thuộc nhóm tư vấn khác')
      }
      if (open?.nguoiGiu) {
        throw new HttpError(409, 'Khách đang được tư vấn viên giữ, chưa thể gửi bước chăm sóc')
      }

      const pendingRows = await gw(
        svc,
        `/data/cham_soc_buoc?sender_id=eq.${enc(senderId)}&trang_thai=in.(cho,tam-dung)&order=buoc.asc,gui_luc.asc&limit=1`,
      ) as ChamSocBuocRow[] | null
      const step = Array.isArray(pendingRows) ? pendingRows[0] ?? null : null
      if (!step) {
        throw new HttpError(404, 'Khách hàng này không còn bước chăm sóc nào đang chờ')
      }

      const now = d.now?.() ?? Date.now()
      const nowIso = new Date(now).toISOString()
      const result = await chayMotBuocChamSoc(
        d,
        {
          svc,
          cauHinh,
          live,
          token,
          pageId,
          now,
          nowIso,
          precheckedHolder: { coHoSoMo: Boolean(open), nguoiGiu: open?.nguoiGiu ?? '' },
        },
        step,
      )
      if (result.quyetDinh === 'bo-qua-trung') {
        throw new HttpError(409, result.ketQua)
      }

      const lich = await docLichChamSoc(gw, svc, senderId)

      return {
        ok: result.quyetDinh !== 'loi' && result.quyetDinh !== 'hoan',
        buoc: step.buoc,
        tieuDe: step.tieu_de,
        quyetDinh: result.quyetDinh,
        ketQua: result.ketQua,
        lich,
      }
    })
  })

  // 5d) POST /api/truyen-thong/hoi-thoai/:senderId/cham-soc/dung (manually stop active nurture schedule)
  app.post('/api/truyen-thong/hoi-thoai/:senderId/cham-soc/dung', async (req: FastifyRequest) => {
    const senderId = assertSender((req.params as { senderId?: string }).senderId)
    const svc = await bffToken()
    const { cauHinh } = await loadEnabled(svc)
    const { isManager } = await assertHoiThoaiAccess(req, svc, cauHinh)

    return serialNurture(senderId, async () => {
      const open = await timHoSoMo(gw, svc, senderId)
      if (!isManager && open && !(await coQuyenHoSoMo(gw, svc, req.user, open))) {
        throw new HttpError(403, 'Hội thoại này thuộc nhóm tư vấn khác')
      }
      if (!isManager && open?.nguoiGiu && open.nguoiGiu !== req.user.username) {
        throw new HttpError(403, 'Hội thoại này đang được nhân viên khác phụ trách, bạn không thể dừng lịch chăm sóc.')
      }

      await dungLichChamSoc(gw, svc, senderId, `Dừng thủ công bởi ${req.user.username}`, { strict: true })

      const lich = await docLichChamSoc(gw, svc, senderId)

      return { ok: true, lich }
    })
  })

  // 6) GET /api/truyen-thong/viec-tu-van
  app.get('/api/truyen-thong/viec-tu-van', async (req: FastifyRequest) => {
    const svc = await bffToken()
    const { cauHinh } = await loadEnabled(svc)
    const me = req.user.username

    const [mine, byGroup, byUser, msgInfo] = await Promise.all([
      cauHinh.quy_trinh_khach
        ? queryTasks(gw, svc, {
            assignee: me,
            processDefinitionKey: cauHinh.quy_trinh_khach,
            sort: 'createTime',
            order: 'desc',
          }, 200)
        : Promise.resolve([]),
      cauHinh.quy_trinh_khach && req.user.roles.length
        ? queryTasks(gw, svc, {
            candidateGroupIn: req.user.roles,
            unassigned: true,
            processDefinitionKey: cauHinh.quy_trinh_khach,
            sort: 'createTime',
            order: 'desc',
          }, 200)
        : Promise.resolve([]),
      cauHinh.quy_trinh_khach
        ? queryTasks(gw, svc, {
            candidateUser: me,
            unassigned: true,
            processDefinitionKey: cauHinh.quy_trinh_khach,
            sort: 'createTime',
            order: 'desc',
          }, 200)
        : Promise.resolve([]),
      docTinCuoiTheoSender(gw, svc),
    ])

    const toRow = (t: FlowableTaskBrief): HoiThoaiListRow => {
      const vm = varsMap(t.variables)
      const senderId = (vm.senderId ?? '').trim()
      const last = senderId ? msgInfo.last.get(senderId) : undefined
      return {
        senderId,
        hoTen: vm.hoTenKhach || (senderId ? msgInfo.firstName.get(senderId) : '') || 'Khách Messenger',
        sanPham: vm.sanPham || '',
        chiNhanh: vm.chiNhanh || '',
        lyDo: vm.lyDoCanNguoi || '',
        tinCuoi: String(last?.noi_dung ?? '').slice(0, 160),
        tinCuoiLuc: last?.tao_luc ?? t.createTime ?? null,
        choTu: t.createTime ?? null,
        nguoiGiu: (t.assignee ?? '').trim(),
        taskId: t.id,
        processInstanceId: t.processInstanceId,
        sdt: vm.sdt || '',
      }
    }

    const mineIds = new Set(mine.map((t) => t.id))
    const waitingMap = new Map<string, FlowableTaskBrief>()
    for (const t of [...byGroup, ...byUser]) {
      if (mineIds.has(t.id) || (t.assignee ?? '').trim()) continue
      if (!waitingMap.has(t.id)) waitingMap.set(t.id, t)
    }

    return {
      dangGiu: mine.map(toRow),
      choNhan: [...waitingMap.values()].map(toRow),
    }
  })

  // 7) POST /api/truyen-thong/viec/:taskId/nhan
  app.post('/api/truyen-thong/viec/:taskId/nhan', async (req: FastifyRequest) => {
    const taskId = assertTaskId((req.params as { taskId?: string }).taskId)
    const svc = await bffToken()
    const { cauHinh } = await loadEnabled(svc)
    const task = await readIntakeTask(svc, taskId, cauHinh)
    const links = await docIdentityLinks(gw, svc, taskId)
    const me = req.user.username
    const allowed = task.assignee === me
      || laQuanLy(req.user.roles)
      || links.users.includes(me)
      || links.groups.some((g) => req.user.roles.includes(g))
    if (!allowed) throw new HttpError(403, 'Bạn không có quyền nhận việc này')

    const { senderId } = await docSenderTuProcess(gw, svc, task.processInstanceId)
    const result = await nhanViec(gw, svc, taskId, me, senderId || undefined)
    if (result === 'da-co-nguoi') {
      const latest = await gw(svc, `/workflow/runtime/tasks/${enc(taskId)}`).catch(() => null) as { assignee?: string | null } | null
      throw new HttpError(409, latest?.assignee ? `${latest.assignee} vừa nhận khách này` : 'Việc này đã có người nhận')
    }
    if (senderId) {
      await dungLichChamSoc(gw, svc, senderId, 'Tư vấn viên đã nhận việc')
    }
    return { ok: true, taskId, nguoiGiu: me, senderId }
  })

  // 8) POST /api/truyen-thong/viec/:taskId/bo-nhan
  app.post('/api/truyen-thong/viec/:taskId/bo-nhan', async (req: FastifyRequest) => {
    const taskId = assertTaskId((req.params as { taskId?: string }).taskId)
    const svc = await bffToken()
    const { cauHinh } = await loadEnabled(svc)
    const task = await readIntakeTask(svc, taskId, cauHinh)
    const me = req.user.username
    if (task.assignee !== me && !laQuanLy(req.user.roles)) {
      throw new HttpError(403, 'Chỉ người đang giữ việc hoặc quản lý mới bỏ nhận được')
    }
    const { senderId } = await docSenderTuProcess(gw, svc, task.processInstanceId)
    await boNhan(gw, svc, taskId, senderId || undefined)
    return { ok: true, taskId, senderId }
  })

  // 9) POST /api/truyen-thong/viec/:taskId/gui (assignee only; never calls Graph for Sandbox)
  app.post('/api/truyen-thong/viec/:taskId/gui', async (req: FastifyRequest) => {
    const taskId = assertTaskId((req.params as { taskId?: string }).taskId)
    const noiDung = String((req.body as { noiDung?: unknown } | null)?.noiDung ?? '').trim()
    if (!noiDung || noiDung.length > 1000) {
      throw new HttpError(400, 'Vui lòng nhập tin nhắn (1–1000 ký tự)')
    }
    const svc = await bffToken()
    const { cauHinh, live, token, pageId } = await loadEnabled(svc)
    const task = await readIntakeTask(svc, taskId, cauHinh)
    if (task.assignee !== req.user.username) {
      throw new HttpError(403, 'Chỉ người đang giữ việc mới gửi được tin nhắn cho khách')
    }

    const { senderId, baiId, hoTen } = await docSenderTuProcess(gw, svc, task.processInstanceId)
    if (!senderId) throw new HttpError(400, 'Hồ sơ chưa gắn mã khách trên kênh')

    let daGuiFb = false
    if (live && laSenderThat(senderId)) {
      try {
        await guiTinMessenger(pageId, senderId, noiDung, token, fetchFn)
        daGuiFb = true
      } catch (err) {
        const safeMsg = String((err as Error)?.message ?? 'Lỗi kết nối Facebook')
          .replace(/access_token=[^&\s]+/gi, 'access_token=***')
          .slice(0, 200)
        throw new HttpError(502, `Không gửi được tin nhắn Messenger: ${safeMsg}`)
      }
    }

    const nowIso = new Date(d.now?.() ?? Date.now()).toISOString()
    await ghiTuongTac(gw, svc, {
      bai_id: baiId,
      external_id: `nv_${req.user.username}_${Date.now()}`,
      loai: 'messenger',
      chieu: 'ra',
      che_do: daGuiFb ? 'facebook' : 'sandbox',
      sender_id: senderId,
      sender_name: `${tenNguoi(req)} (Tư vấn viên)`,
      noi_dung: noiDung,
    })
    await damBaoHoiThoai(gw, svc, { senderId, hoTen, baiId, cheDo: daGuiFb ? 'facebook' : 'sandbox' })
    await capNhatHoiThoai(gw, svc, senderId, { nv_tra_loi_cuoi: nowIso, nhan_tu_app_fb: false })
    await dungLichChamSoc(gw, svc, senderId, 'Tư vấn viên đã trả lời')
    return { ok: true, daGuiFb, senderId }
  })

  // 10) POST /api/truyen-thong/viec/:taskId/da-quyet (post-decision hook called after POST /api/tasks/:id)
  app.post('/api/truyen-thong/viec/:taskId/da-quyet', async (req: FastifyRequest) => {
    const taskId = assertTaskId((req.params as { taskId?: string }).taskId)
    const body = (req.body ?? {}) as { chamSoc?: unknown }
    const chamSoc: 'co' | 'khong' = body.chamSoc === 'co' ? 'co' : 'khong'

    const svc = await bffToken()
    const { cauHinh } = await loadEnabled(svc)
    const me = req.user.username
    const isManager = laQuanLy(req.user.roles)

    const histTask = await gw(svc, `/workflow/history/historic-task-instances/${enc(taskId)}`).catch((err) => {
      if (upstreamStatusOf(err) === 404) throw new HttpError(404, 'Không tìm thấy việc đã hoàn thành này')
      throw err
    }) as { id?: string; processInstanceId?: string; processDefinitionId?: string; assignee?: string | null; endTime?: string | null } | null
    if (!histTask?.id) {
      throw new HttpError(404, 'Không tìm thấy việc đã hoàn thành này')
    }
    const procKey = keyOf(histTask.processDefinitionId)
    if (!cauHinh.quy_trinh_khach || !procKey || procKey !== cauHinh.quy_trinh_khach) {
      throw new HttpError(400, 'Việc này không thuộc quy trình tiếp nhận khách hàng')
    }
    if (!isManager && histTask.assignee !== me) {
      throw new HttpError(403, 'Chỉ người đã xử lý việc này hoặc quản lý mới cập nhật được trạng thái khách')
    }
    if (histTask.endTime == null) {
      throw new HttpError(409, 'Việc này chưa hoàn thành quyết định')
    }

    const processInstanceId = (histTask.processInstanceId ?? '').trim()
    if (!processInstanceId) {
      throw new HttpError(502, 'Không xác định được hồ sơ gắn với việc này')
    }

    let senderId = ''
    let histDecision = ''
    let hoTen = ''
    let sanPham = ''

    const histVars = await gw(
      svc,
      `/workflow/history/historic-variable-instances?processInstanceId=${enc(processInstanceId)}&size=100`,
    ) as { data?: Array<{ variable?: { name?: string; value?: unknown }; name?: string; value?: unknown }> } | null
    for (const item of Array.isArray(histVars?.data) ? histVars.data : []) {
      const name = item?.variable?.name ?? item?.name ?? ''
      const val = item?.variable?.value ?? item?.value
      const str = val == null ? '' : String(val).trim()
      if (name === 'senderId' && !senderId) senderId = str
      if (name === 'decision' && str) histDecision = str
      if (name === 'hoTenKhach' && str) hoTen = str
      if (name === 'sanPham' && str) sanPham = str
    }
    if (!senderId) {
      const rows = await gw(
        svc,
        `/data/khach_tu_kenh?process_instance_id=eq.${enc(processInstanceId)}&limit=1`,
      ).catch(() => []) as KhachTuKenhRow[] | null
      const row = Array.isArray(rows) ? rows[0] ?? null : null
      if (row) {
        senderId = (row.sender_id ?? '').trim()
        hoTen = hoTen || (row.ho_ten ?? '').trim()
        sanPham = sanPham || (row.san_pham ?? '').trim()
      }
    }

    if (senderId) xoaCacheGiu(senderId)

    const effectiveDecision = histDecision === 'duyet' || histDecision === 'tu-choi' ? histDecision : ''

    // Map authoritative Flowable decision + chamSoc onto api.khach_tu_kenh.giai_doan CHECK values (036_truyen_thong_nang_cao.sql):
    // 'da-chot' (Chốt), 'da-bao-gia' (Hẹn chăm sóc lại), 'ngung' (Không tiếp tục).
    const giaiDoan: GiaiDoanKhach = effectiveDecision === 'duyet'
      ? 'da-chot'
      : (effectiveDecision === 'tu-choi' && chamSoc === 'co' ? 'da-bao-gia' : 'ngung')

    const nowIso = new Date(d.now?.() ?? Date.now()).toISOString()
    await gw(svc, `/data/khach_tu_kenh?process_instance_id=eq.${enc(processInstanceId)}`, {
      method: 'PATCH',
      body: { giai_doan: giaiDoan, lan_tuong_tac_cuoi: nowIso },
    }).catch(() => null)

    if (senderId) {
      if (effectiveDecision === 'tu-choi' && chamSoc === 'co' && cauHinh.bat_cham_soc !== false) {
        const ht = await docHoiThoai(gw, svc, senderId)
        if (!ht?.tu_choi_cham_soc) {
          if (!ht) {
            await damBaoHoiThoai(gw, svc, {
              senderId,
              hoTen,
              sanPham,
              cheDo: laSenderThat(senderId) && cauHinh.che_do === 'facebook' ? 'facebook' : 'sandbox',
            })
          }
          const nguon = await docSanPhamTuEkg(gw, svc, cauHinh.nguon_slug).catch(() => ({ slug: '', daXacNhanEkg: false, items: [] as SanPhamTriThuc[] }))
          const sp = chonSanPhamPhuHop(sanPham || ht?.san_pham || '', nguon.items)[0] ?? null
          await taoLichChamSoc(gw, svc, senderId, 'day-du', {
            hoTen: hoTen || ht?.ho_ten,
            sanPham: sanPham || ht?.san_pham,
            sp,
            pageName: cauHinh.page_name,
            now: d.now?.(),
            replace: true,
          })
        }
      } else {
        await dungLichChamSoc(
          gw,
          svc,
          senderId,
          effectiveDecision === 'duyet' ? 'Khách đã chốt' : 'Không tiếp tục tư vấn',
        )
      }
    }

    return { ok: true, senderId, giaiDoan, chamSoc }
  })

  // 11) GET /api/truyen-thong/thong-bao (returns empty when disabled or unauthorized so App.vue polling stays silent)
  app.get('/api/truyen-thong/thong-bao', async (req: FastifyRequest) => {
    const svc = await bffToken()
    const cauHinh = await docCauHinh(gw, svc, env)
    if (cauHinh.bat_kenh_khach === false) return { items: [] }

    const isManager = laQuanLy(req.user.roles)
    const nhomTuVan = await docNhomTuVan(d, svc, cauHinh)
    const isConsultant = req.user.roles.some((r) => nhomTuVan.has(r))
    if (!isManager && !isConsultant) return { items: [] }

    const now = d.now?.() ?? Date.now()
    const me = req.user.username
    const out: Array<{
      id: string
      loai: 'cho-lau' | 'tra-ve'
      senderId: string
      taskId: string
      hoTen: string
      moTa: string
      luc: string | null
    }> = []

    const unassigned = cauHinh.quy_trinh_khach
      ? await queryTasks(gw, svc, {
          processDefinitionKey: cauHinh.quy_trinh_khach,
          unassigned: true,
          sort: 'createTime',
          order: 'asc',
        }, 100)
      : []
    const linksList = await Promise.all(unassigned.map((t) => docIdentityLinks(gw, svc, t.id)))
    for (let i = 0; i < unassigned.length; i++) {
      const task = unassigned[i]
      const createdMs = Date.parse(task.createTime ?? '')
      if (!Number.isFinite(createdMs) || now - createdMs <= CHO_QUA_LAU_MS) continue
      const links = linksList[i]
      const visible = isManager
        || links.users.includes(me)
        || links.groups.some((g) => req.user.roles.includes(g))
      if (!visible) continue
      const vm = varsMap(task.variables)
      out.push({
        id: `cho-lau_${task.id}`,
        loai: 'cho-lau',
        senderId: (vm.senderId ?? '').trim(),
        taskId: task.id,
        hoTen: vm.hoTenKhach || 'Khách Messenger',
        moTa: vm.lyDoCanNguoi || 'Khách chờ hơn 3 phút chưa có người nhận',
        luc: task.createTime ?? null,
      })
    }

    for (const a of traVeAlerts) {
      if (now - Date.parse(a.luc) > TRA_VE_ALERT_TTL_MS) continue
      const visible = isManager || a.nguoiCu === me || a.nhom.some((g) => req.user.roles.includes(g))
      if (!visible) continue
      out.push({
        id: `tra-ve_${a.taskId}_${a.luc}`,
        loai: 'tra-ve',
        senderId: a.senderId,
        taskId: a.taskId,
        hoTen: a.hoTen,
        moTa: `${a.nguoiCu} im lặng quá ${a.phut} phút, việc đã trả về nhóm`,
        luc: a.luc,
      })
    }

    return { items: out }
  })

  // ---------------- Background worker (60s) ----------------
  let running = false
  const tick = async (): Promise<void> => {
    if (running) return
    running = true
    try {
      await chayWorkerKenhKhach(d, traVeAlerts)
    } catch (err) {
      d.log.warn({ err: (err as Error).message }, 'kenh-khach: worker tick failed')
    } finally {
      running = false
    }
  }

  if (env.TRUYEN_THONG_WORKER !== 'off') {
    const timer = setInterval(() => { void tick() }, 60_000)
    timer.unref?.()
    app.addHook('onClose', async () => { clearInterval(timer) })
  }
  app.decorate('kenhKhachTick', tick)
  app.decorate('chamSocTick', tick)
}

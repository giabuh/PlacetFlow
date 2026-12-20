// SPDX-License-Identifier: Apache-2.0
// Builds the `kenhKhach` black-box seal block capturing AI price/discount commitments and Quy chế blocks (spec 4.6).
import { tachPhanTram, tachSoTienVnd } from './kiem-soat.ts'
import { docCauHinh, docSanPhamTuEkg, parseGiaVnd, type GwFn } from './nguon-tri-thuc.ts'
import type { KhachTuKenhRow, SanPhamTriThuc, TruyenThongCauHinh, TuongTacFbRow } from './types.ts'

const enc = encodeURIComponent

export const MAU_QUY_TRINH_KHACH = 'tiep-nhan-khach'

const MAX_ENTRIES = 30
const MAX_TEXT_LEN = 500
const MAX_CAN_CU = 10
// Keeps serialized kenhKhach comfortably under api.ghi_hop_den's 65,536-byte UTF-8 jsonb cap
// even after adding wrapper metadata and Postgres jsonb::text formatting whitespace.
const MAX_KHOI_BYTES = 48_000

const NHAN_VIEN_FOLDED_RE = /\((?:tu van vien|nhan vien)\)|^nhan vien\b/

export type CanCuEkg = {
  ma: string
  gia: string
  bang?: string
}

export type KhoiKenhKhach = {
  traLoiTuDong: Array<{ luc: string; noiDung: string; canCu: CanCuEkg[] }>
  biChan: Array<{ luc: string; noiDung: string; lyDo: string }>
  baiId: string | null
  chamSoc: 'co' | 'khong'
}

export type EkgRefInput = {
  ma: string
  ten: string
  giaHienThi: string
  gia?: number | null
  uuDai?: string
  bang?: string
}

export type DungKhoiKenhKhachExtra = {
  baiId: string | null
  chamSoc: 'co' | 'khong'
  ekg?: readonly EkgRefInput[]
}

export type DocKhoiKenhKhachOpts = {
  senderId?: string
  baiId?: string | null
  chamSoc?: 'co' | 'khong'
  env?: NodeJS.ProcessEnv
  cauHinh?: TruyenThongCauHinh
}

const fold = (s: string): string =>
  s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/\s+/g, ' ').trim()

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const catChuoi = (s: unknown, max = MAX_TEXT_LEN): string => String(s ?? '').trim().slice(0, max)

const laNhanVien = (senderName: string | null | undefined): boolean =>
  NHAN_VIEN_FOLDED_RE.test(fold(String(senderName ?? '')))

const laBiChan = (row: TuongTacFbRow): boolean =>
  Array.isArray(row.canh_bao) && row.canh_bao.length > 0

const coGiaHoacUuDai = (text: string): boolean =>
  Boolean(text) && (tachSoTienVnd(text).length > 0 || tachPhanTram(text).length > 0)

function matchesWholeToken(foldedHaystack: string, foldedNeedle: string): boolean {
  if (foldedNeedle.length < 2) return false
  const startBoundary = /^[\p{L}\p{N}]/u.test(foldedNeedle) ? '(?<![\\p{L}\\p{N}])' : ''
  const endBoundary = /[\p{L}\p{N}]$/u.test(foldedNeedle) ? '(?![\\p{L}\\p{N}])' : ''
  return new RegExp(`${startBoundary}${escapeRe(foldedNeedle)}${endBoundary}`, 'u').test(foldedHaystack)
}

function trichLyDo(canhBao: readonly unknown[]): string {
  const parts: string[] = []
  for (const item of canhBao) {
    if (typeof item === 'string') {
      const s = item.trim()
      if (s) parts.push(s)
    } else if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>
      const lyDo = typeof rec.lyDo === 'string' ? rec.lyDo.trim() : ''
      if (lyDo) {
        parts.push(lyDo)
      } else {
        const loai = typeof rec.loai === 'string' ? rec.loai.trim() : ''
        const giaTri = typeof rec.giaTri === 'string' ? rec.giaTri.trim() : ''
        const fallback = [loai, giaTri].filter(Boolean).join(': ')
        if (fallback) parts.push(fallback)
      }
    }
  }
  const joined = [...new Set(parts)].join('; ').slice(0, MAX_TEXT_LEN)
  return joined || 'Bị Quy chế giữ lại'
}

function giaOf(item: EkgRefInput): number | null {
  if (typeof item.gia === 'number' && Number.isFinite(item.gia) && item.gia > 0) return Math.round(item.gia)
  return parseGiaVnd(item.giaHienThi)
}

function toCanCu(item: EkgRefInput): CanCuEkg {
  return {
    ma: String(item.ma ?? '').trim(),
    gia: String(item.giaHienThi ?? '').trim(),
    ...(item.bang ? { bang: item.bang } : {}),
  }
}

function trichCanCu(row: TuongTacFbRow, noiDung: string, ekg: readonly EkgRefInput[]): CanCuEkg[] {
  const out: CanCuEkg[] = []
  const seen = new Set<string>()
  const add = (entry: CanCuEkg): void => {
    if (!entry.ma || seen.has(entry.ma) || out.length >= MAX_CAN_CU) return
    seen.add(entry.ma)
    out.push(entry)
  }

  // Optional structured references attached to the row itself (future-proof)
  const rawCanCu = (row as Record<string, unknown>).can_cu
  if (Array.isArray(rawCanCu)) {
    for (const item of rawCanCu) {
      if (!item || typeof item !== 'object') continue
      const rec = item as Record<string, unknown>
      const ma = typeof rec.ma === 'string' ? rec.ma.trim() : ''
      const gia = typeof rec.gia === 'string' ? rec.gia.trim() : ''
      const bang = typeof rec.bang === 'string' && rec.bang.trim() ? rec.bang.trim() : undefined
      if (ma) add({ ma, gia, ...(bang ? { bang } : {}) })
    }
  }

  if (!ekg.length || !noiDung) return out

  const folded = fold(noiDung)
  const pricesInText = new Set(tachSoTienVnd(noiDung).map((m) => m.value))
  const percentsInText = new Set(tachPhanTram(noiDung).map((p) => p.value))
  const coveredPrices = new Set<number>()

  // 1) Direct product name or code mentions
  for (const item of ekg) {
    const tenFold = fold(item.ten ?? '')
    const maFold = fold(String(item.ma ?? '').trim())
    const nameHit = matchesWholeToken(folded, tenFold)
    const codeHit = matchesWholeToken(folded, maFold)
    if (nameHit || codeHit) {
      add(toCanCu(item))
      const p = giaOf(item)
      if (p) coveredPrices.add(p)
    }
  }

  // 2) Prices mentioned in the reply that were not already explained by a named product
  for (const price of pricesInText) {
    if (coveredPrices.has(price)) continue
    for (const item of ekg) {
      if (giaOf(item) === price) add(toCanCu(item))
    }
  }

  // 3) Fallback: percentage discount matched against EKG item uuDai when no name/price matched
  if (!out.length && percentsInText.size > 0) {
    for (const item of ekg) {
      if (!item.uuDai) continue
      const itemPercents = tachPhanTram(item.uuDai).map((p) => p.value)
      if (itemPercents.some((p) => percentsInText.has(p))) add(toCanCu(item))
    }
  }

  return out
}

export function laQuyTrinhKenhKhach(
  processKey: string | null | undefined,
  cauHinh: Pick<TruyenThongCauHinh, 'bat_kenh_khach' | 'quy_trinh_khach'>,
): boolean {
  const key = String(processKey ?? '').trim()
  if (!key || cauHinh.bat_kenh_khach === false) return false
  return key === cauHinh.quy_trinh_khach || key === MAU_QUY_TRINH_KHACH
}

export function dungKhoiKenhKhach(
  tuongTac: readonly TuongTacFbRow[],
  extra: DungKhoiKenhKhachExtra,
): KhoiKenhKhach {
  const ekg = extra.ekg ?? []
  const baiId = String(extra.baiId ?? '').trim() || null
  const chamSoc: 'co' | 'khong' = extra.chamSoc === 'co' ? 'co' : 'khong'

  // luong-khach.ts persists canh_bao on BOTH the incoming 'vao' row (external_id = mid, phan_hoi = traLoi)
  // and the outgoing 'ra' row (external_id = 'reply_' + mid, noi_dung = traLoi). Deduplicate paired turns
  // in favor of the 'ra' row while keeping any standalone blocked 'vao' row intact.
  const blockedReplyBaseIds = new Set<string>()
  const blockedOutFingerprints: Array<{ noiDung: string; lyDo: string; ms: number }> = []
  for (const row of tuongTac) {
    if (row.chieu !== 'ra' || !laBiChan(row)) continue
    if (row.external_id?.startsWith('reply_')) {
      blockedReplyBaseIds.add(row.external_id.slice('reply_'.length))
    }
    blockedOutFingerprints.push({
      noiDung: String(row.noi_dung ?? '').trim(),
      lyDo: trichLyDo(row.canh_bao),
      ms: Date.parse(row.tao_luc ?? ''),
    })
  }

  const traLoiTuDong: KhoiKenhKhach['traLoiTuDong'] = []
  const biChan: KhoiKenhKhach['biChan'] = []

  for (const row of tuongTac) {
    const luc = String(row.tao_luc ?? '')
    const rawText = String(row.noi_dung ?? '').trim()

    if (laBiChan(row)) {
      const lyDo = trichLyDo(row.canh_bao)
      if (row.chieu === 'vao') {
        if (row.external_id && blockedReplyBaseIds.has(row.external_id)) continue
        const phanHoi = String(row.phan_hoi ?? '').trim()
        const inMs = Date.parse(luc)
        const paired = Boolean(phanHoi) && blockedOutFingerprints.some((out) =>
          out.noiDung === phanHoi
          && out.lyDo === lyDo
          && (Number.isNaN(inMs) || Number.isNaN(out.ms) || Math.abs(out.ms - inMs) <= 60_000))
        if (paired) continue
      }
      biChan.push({
        luc,
        noiDung: catChuoi(rawText, MAX_TEXT_LEN),
        lyDo,
      })
      continue
    }

    if (row.chieu === 'ra' && !laNhanVien(row.sender_name) && coGiaHoacUuDai(rawText)) {
      traLoiTuDong.push({
        luc,
        noiDung: catChuoi(rawText, MAX_TEXT_LEN),
        canCu: trichCanCu(row, rawText, ekg),
      })
    }
  }

  const out: KhoiKenhKhach = {
    traLoiTuDong: traLoiTuDong.slice(-MAX_ENTRIES),
    biChan: biChan.slice(-MAX_ENTRIES),
    baiId,
    chamSoc,
  }

  while (
    Buffer.byteLength(JSON.stringify(out), 'utf8') > MAX_KHOI_BYTES
    && (out.traLoiTuDong.length > 0 || out.biChan.length > 0)
  ) {
    if (out.biChan.length >= out.traLoiTuDong.length && out.biChan.length > 0) {
      out.biChan.shift()
    } else if (out.traLoiTuDong.length > 0) {
      out.traLoiTuDong.shift()
    } else {
      out.biChan.shift()
    }
  }

  return out
}

export async function docKhoiKenhKhach(
  gw: GwFn,
  svc: string,
  processInstanceId: string,
  opts: DocKhoiKenhKhachOpts = {},
): Promise<KhoiKenhKhach | null> {
  let senderId = String(opts.senderId ?? '').trim()
  let baiId = String(opts.baiId ?? '').trim() || null
  const chamSoc: 'co' | 'khong' = opts.chamSoc === 'co' ? 'co' : 'khong'

  if ((!senderId || !baiId) && processInstanceId.trim()) {
    const khachRows = await gw(
      svc,
      `/data/khach_tu_kenh?process_instance_id=eq.${enc(processInstanceId)}&limit=1`,
    ).catch(() => []) as KhachTuKenhRow[] | null
    const row = Array.isArray(khachRows) ? khachRows[0] ?? null : null
    if (row) {
      if (!senderId) senderId = String(row.sender_id ?? '').trim()
      if (!baiId) baiId = String(row.bai_id ?? '').trim() || null
    }
  }

  if (!senderId) return null

  const [rawRows, ekg] = await Promise.all([
    gw(
      svc,
      `/data/tuong_tac_fb?sender_id=eq.${enc(senderId)}&order=tao_luc.asc&limit=200`,
    ).catch(() => []) as Promise<TuongTacFbRow[] | null>,
    (async (): Promise<EkgRefInput[]> => {
      try {
        const cfg = opts.cauHinh ?? (await docCauHinh(gw, svc, opts.env))
        const nguon = await docSanPhamTuEkg(gw, svc, cfg.nguon_slug)
        const bang = nguon.slug ? `ngoai_${nguon.slug}` : undefined
        return nguon.items.map((sp: SanPhamTriThuc) => ({
          ma: sp.id,
          ten: sp.ten,
          giaHienThi: sp.giaHienThi,
          gia: sp.gia,
          uuDai: sp.uuDai,
          ...(bang ? { bang } : {}),
        }))
      } catch {
        return []
      }
    })(),
  ])

  const rows = Array.isArray(rawRows) ? rawRows : []
  return dungKhoiKenhKhach(rows, { baiId, chamSoc, ekg })
}

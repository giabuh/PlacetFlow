// SPDX-License-Identifier: Apache-2.0
// Pure view helpers and SSE reader for the AI Marketing & Facebook workflow screen.
import type {
  BaiKiemSoatBundle,
  BaiTruyenThongRow,
  BuocAgentMa,
  CheDoChiaLead,
  GiaiDoanKhach,
  KhachTuKenhRow,
  KiemSoatResult,
  KiemSoatTrangThai,
  MediaAttachmentItem,
  NenTangSkill,
  NhanVienTuVanCfg,
  PhuongAnKey,
  QuickReplyOption,
  QuyCheDieu,
  SanPhamTriThuc,
  SseBuocEvent,
  TrangThaiBai,
  TruyenThongCauHinh,
  TruyenThongSkillRow,
  TuongTacFbRow,
  VideoAiMeta,
  VideoZoomCue,
} from '../../../../server/truyen-thong/types.ts'
import type { ChamSocBuocRow, HoiThoaiRow, TrangThaiHoiThoai } from '../../../../server/truyen-thong/types.ts'
import { parseSse, type SseEvent, type SseStreamLike } from '../ban-sao/stream.ts'
import type { Tone } from '../../ui/status.ts'

export type {
  BaiKiemSoatBundle,
  BaiTruyenThongRow,
  BuocAgentMa,
  CheDoChiaLead,
  GiaiDoanKhach,
  KhachTuKenhRow,
  KiemSoatResult,
  KiemSoatTrangThai,
  MediaAttachmentItem,
  NenTangSkill,
  NhanVienTuVanCfg,
  PhuongAnKey,
  QuickReplyOption,
  QuyCheDieu,
  SanPhamTriThuc,
  SseBuocEvent,
  TrangThaiBai,
  TruyenThongCauHinh,
  TruyenThongSkillRow,
  TuongTacFbRow,
  VideoAiMeta,
  VideoZoomCue,
}

export type BaiTruyenThongItem = BaiTruyenThongRow & {
  soBinhLuan: number
  soTinNhan: number
  soKhach: number
}

export type { ChamSocBuocRow, HoiThoaiRow, TrangThaiHoiThoai }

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

export type ViecTuVanResponse = {
  toi?: string
  laQuanLy?: boolean
  dangGiu: HoiThoaiListRow[]
  choNhan: HoiThoaiListRow[]
}

export type HoiThoaiNhom = {
  choNguoi: HoiThoaiListRow[]
  dangTuVan: HoiThoaiListRow[]
  chamSoc: HoiThoaiListRow[]
  tuDong: HoiThoaiListRow[]
}

export type HoiThoaiListResponse = {
  laQuanLy: boolean
  toi: string
  nhom: HoiThoaiNhom
  danhSachTuVan?: Array<NhanVienTuVanCfg & { nhom?: string[] }>
}

export type TuVanOption = {
  username: string
  label: string
}

export type ThongKeFb = {
  luotThich: number
  luotBinhLuan: number
  luotChiaSe: number
  nguon: 'facebook' | 'sandbox'
}

export type ChiTietBaiResponse = {
  bai: BaiTruyenThongRow | null
  thongKeFb: ThongKeFb
  tuongTac: TuongTacFbRow[]
  khach: KhachTuKenhRow[]
  pausedSenders?: string[]
}

export type ChannelTab = 'hoi-thoai' | 'bai-dang' | 'soan'

export function nextRovingIndex(key: string, current: number, length: number, vertical = false): number | null {
  if (length <= 1) return null
  if (key === 'ArrowRight' || (vertical && key === 'ArrowDown')) return (current + 1) % length
  if (key === 'ArrowLeft' || (vertical && key === 'ArrowUp')) return (current - 1 + length) % length
  if (key === 'Home') return 0
  if (key === 'End') return length - 1
  return null
}

export function normalizeChannelTab(raw: string | undefined): ChannelTab {
  if (raw === 'soan' || raw === 'studio') return 'soan'
  if (raw === 'bai-dang' || raw === 'posts') return 'bai-dang'
  return 'hoi-thoai'
}

export function posterSourceCaption(post: Pick<BaiTruyenThongRow, 'poster_nguon'> | null | undefined): string {
  return post?.poster_nguon === 'ai' ? 'Ảnh vẽ bởi Image AI' : 'Banner từ ảnh thực tế & dữ liệu EKG'
}

export function buildTuVanOptions(input: {
  fromHoiThoai?: readonly NhanVienTuVanCfg[]
  fromConfig?: readonly NhanVienTuVanCfg[]
  defaultUser?: string
  nhom?: HoiThoaiNhom | null
  toi?: string
}): TuVanOption[] {
  const names = new Map<string, string>()
  const add = (username: string | undefined, ten?: string) => {
    const u = String(username ?? '').trim()
    if (!u) return
    const cleanTen = String(ten ?? '').trim()
    const existing = names.get(u) ?? ''
    names.set(u, cleanTen || existing)
  }
  for (const item of input.fromHoiThoai ?? []) add(item.username, item.ten)
  for (const item of input.fromConfig ?? []) add(item.username, item.ten)
  add(input.defaultUser)
  if (input.nhom) {
    for (const r of [...input.nhom.choNguoi, ...input.nhom.dangTuVan, ...input.nhom.chamSoc, ...input.nhom.tuDong]) {
      add(r.nguoiGiu)
    }
  }
  if (names.size === 0) add(input.toi)
  return [...names.entries()].map(([username, ten]) => ({
    username,
    label: ten && ten !== username ? `${ten} (${username})` : username,
  }))
}

export type ChiTietHoiThoai = {
  row: HoiThoaiListRow
  messages: TuongTacFbRow[]
  khach: KhachTuKenhRow | null
  lich: ChamSocBuocRow[]
  laQuanLy: boolean
  toi: string
}

export type ThongBaoKenhKhachItem = {
  id: string
  loai: 'cho-lau' | 'tra-ve'
  senderId: string
  taskId: string
  hoTen: string
  moTa: string
  luc: string | null
}

export type QuyetDinhNut = 'chot' | 'hen-lai' | 'khong-tiep-tuc'
export type QuyetDinhPayload = {
  decision: 'duyet' | 'tu-choi'
  chamSoc: 'co' | 'khong'
}

export function quyetDinhTuNut(nut: QuyetDinhNut): QuyetDinhPayload {
  switch (nut) {
    case 'chot':
      return { decision: 'duyet', chamSoc: 'khong' }
    case 'hen-lai':
      return { decision: 'tu-choi', chamSoc: 'co' }
    case 'khong-tiep-tuc':
      return { decision: 'tu-choi', chamSoc: 'khong' }
  }
}

export function choBaoLau(iso: string | null | undefined, now = Date.now()): string {
  const t = Date.parse(iso ?? '')
  if (!Number.isFinite(t)) return ''
  const m = Math.max(0, Math.round((now - t) / 60_000))
  if (m < 1) return 'vừa xong'
  if (m < 60) return `${m} phút`
  const h = Math.round(m / 60)
  return h < 24 ? `${h} giờ` : `${Math.round(h / 24)} ngày`
}

export function nhanTrangThaiViec(
  row: Pick<HoiThoaiListRow, 'lyDo' | 'choTu' | 'nguoiGiu'>,
  now = Date.now(),
): { label: string; tone: Tone; icon: string } {
  const lyDo = (row.lyDo || '').toLowerCase()
  if (/quy chế|chặn|vượt|ngoài ưu đãi|ngoài mức|giảm/.test(lyDo)) {
    return { label: 'Vượt quy chế', tone: 'bad', icon: 'shield' }
  }
  if (/gọi điện|đến hạn gọi/.test(lyDo)) {
    return { label: 'Đến hạn gọi', tone: 'current', icon: 'call' }
  }
  if (/chăm sóc/.test(lyDo)) {
    return { label: 'Chăm sóc', tone: 'current', icon: 'repeat' }
  }
  const wait = choBaoLau(row.choTu, now)
  if (wait && wait !== 'vừa xong') {
    return { label: `Khách chờ ${wait}`, tone: 'wait', icon: 'clock' }
  }
  return { label: row.nguoiGiu ? 'Đang tư vấn' : 'Chờ nhận', tone: row.nguoiGiu ? 'current' : 'wait', icon: 'clock' }
}

export function phutTruoc(iso: string | null | undefined, now = Date.now()): string {
  const t = Date.parse(iso ?? '')
  if (!Number.isFinite(t)) return ''
  const m = Math.max(0, Math.round((now - t) / 60_000))
  if (m < 1) return 'vừa xong'
  if (m < 60) return `${m} phút`
  const h = Math.round(m / 60)
  return h < 24 ? `${h} giờ` : `${Math.round(h / 24)} ngày`
}

export type CauHinhResponse = {
  cauHinh: TruyenThongCauHinh
  nguon: { slug: string; daXacNhanEkg: boolean; items: SanPhamTriThuc[] }
  quyChe: QuyCheDieu[]
  skills?: TruyenThongSkillRow[]
  coTokenFacebook: boolean
  coGeminiKey?: boolean
  coQuyenCauHinh: boolean
}

export type KhachFunnelResponse = {
  items: KhachTuKenhRow[]
  thongKeGiaiDoan: Record<GiaiDoanKhach, number>
  taiNhanVien: Array<{ username: string; dangMo: number; daChot: number; tong: number }>
  nhomQuanTam: Array<{ sanPham: string; soQuanTam: number; soCoSdt: number; soDaChot: number }>
}

export type TimelineStepView = {
  ma: BuocAgentMa
  nhan: string
  trangThai: 'cho' | 'dang-chay' | 'xong' | 'loi'
  tomTat: string
}

export const AGENT_STEPS: ReadonlyArray<{ ma: BuocAgentMa; nhan: string }> = [
  { ma: 'ekg', nhan: 'Đọc dữ liệu EKG' },
  { ma: 'quy-che', nhan: 'Soi Quy chế & Từ cấm' },
  { ma: 'viet-bai', nhan: 'Viết 2 phương án A/B' },
  { ma: 've-anh', nhan: 'Vẽ Poster AI' },
  { ma: 'kiem-soat', nhan: 'Kiểm soát chống bịa số' },
  { ma: 'trinh-duyet', nhan: 'Lưu bản thảo & sẵn sàng gửi duyệt' },
]

export function kiemSoatTone(trangThai: KiemSoatTrangThai | string | undefined): Tone {
  if (trangThai === 'hop-le') return 'good'
  if (trangThai === 'canh-bao') return 'wait'
  if (trangThai === 'chan') return 'bad'
  return 'neutral'
}

export function kiemSoatLabel(trangThai: KiemSoatTrangThai | string | undefined): string {
  if (trangThai === 'hop-le') return 'Đạt chuẩn EKG'
  if (trangThai === 'canh-bao') return 'Cần rà soát'
  if (trangThai === 'chan') return 'Phát hiện lỗi quy chế'
  return 'Chưa kiểm tra'
}

export function postStatusBadge(trangThai: TrangThaiBai | string): { label: string; tone: Tone } {
  switch (trangThai) {
    case 'da-dang': return { label: 'Đã đăng', tone: 'good' }
    case 'cho-duyet': return { label: 'Chờ duyệt', tone: 'current' }
    case 'tu-choi': return { label: 'Từ chối', tone: 'bad' }
    case 'loi-dang': return { label: 'Lỗi đăng', tone: 'bad' }
    default: return { label: 'Bản thảo', tone: 'neutral' }
  }
}

export function giaiDoanBadge(stage: GiaiDoanKhach | string | undefined): { label: string; tone: Tone } {
  switch (stage) {
    case 'da-chot': return { label: 'Đã chốt', tone: 'good' }
    case 'da-mo-ho-so': return { label: 'Đã giao tư vấn', tone: 'current' }
    case 'cho-sdt': return { label: 'Đang xin SĐT', tone: 'wait' }
    case 'da-bao-gia': return { label: 'Đã báo giá', tone: 'wait' }
    case 'ngung': return { label: 'Tạm dừng', tone: 'neutral' }
    default: return { label: 'Mới quan tâm', tone: 'neutral' }
  }
}

export function nenTangLabel(platform: NenTangSkill | string): string {
  switch (platform) {
    case 'tiktok': return 'TikTok'
    case 'zalo': return 'Zalo OA'
    case 'instagram': return 'Instagram'
    case 'linkedin': return 'LinkedIn'
    default: return 'Facebook'
  }
}

export function stepTone(trangThai: TimelineStepView['trangThai']): Tone {
  if (trangThai === 'xong') return 'good'
  if (trangThai === 'dang-chay') return 'current'
  if (trangThai === 'loi') return 'bad'
  return 'neutral'
}

export function stepStatusLabel(trangThai: TimelineStepView['trangThai']): string {
  if (trangThai === 'xong') return 'Xong'
  if (trangThai === 'dang-chay') return 'Đang chạy'
  if (trangThai === 'loi') return 'Lỗi'
  return 'Chờ'
}

export function buildTimelineSteps(events: readonly SseBuocEvent[]): TimelineStepView[] {
  const byMa = new Map<BuocAgentMa, SseBuocEvent>()
  for (const ev of events) byMa.set(ev.ma, ev)
  return AGENT_STEPS.map((base) => {
    const hit = byMa.get(base.ma)
    return {
      ma: base.ma,
      nhan: hit?.nhan || base.nhan,
      trangThai: hit?.trangThai ?? 'cho',
      tomTat: hit?.tomTat ?? '',
    }
  })
}

export async function readAgentStream(
  body: SseStreamLike | null,
  onEvent: (ev: SseEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  if (!body) return
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let tail = ''
  try {
    for (;;) {
      if (signal?.aborted) break
      const { done, value } = await reader.read()
      if (done) break
      const { events, rest } = parseSse(tail + decoder.decode(value, { stream: true }))
      tail = rest
      for (const ev of events) {
        onEvent(ev)
        if (ev.event === 'hoan-tat' || ev.event === 'loi-phien') return
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

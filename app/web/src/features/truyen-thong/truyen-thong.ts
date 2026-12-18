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

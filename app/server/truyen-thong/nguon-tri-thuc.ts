// SPDX-License-Identifier: Apache-2.0
// Loads communication config, EKG/external CSV catalog rows, and internal regulation clauses via PostgREST.
import type { GwOptions } from '../infra/platform.ts'
import type {
  CheDoChiaLead,
  NhanVienTuVanCfg,
  QuyCheDieu,
  SanPhamTriThuc,
  TruyenThongCauHinh,
  TruyenThongSkillRow,
} from './types.ts'

export type { QuyCheDieu }

export type GwFn = (token: string, path: string, opts?: GwOptions) => Promise<unknown>

const enc = encodeURIComponent
const SLUG_RE = /^[a-z][a-z0-9_]{0,39}$/

export const DEFAULT_CAU_HINH: TruyenThongCauHinh = {
  che_do: 'sandbox',
  page_id: '',
  page_name: '',
  nguon_slug: '',
  quy_che_ma: 'quy-che-truyen-thong',
  quy_trinh_duyet: 'duyet-truyen-thong',
  quy_trinh_khach: 'tu-van-khach-hang',
  nguoi_nhan_mac_dinh: 'nv.kinhdoanh',
  giong_van: 'Chuyên nghiệp, rõ ràng, trung thực số liệu, kêu gọi nhắn tin tư vấn.',
  tu_cam: ['cam kết 100%', 'rẻ nhất thị trường', 'hoàn tiền 100% không điều kiện'],
  mau_tra_loi_cong_khai: 'Cảm ơn anh/chị đã quan tâm! Bên em đã gửi chi tiết thông tin và báo giá qua tin nhắn Messenger cho anh/chị rồi ạ.',
  mau_du_phong: 'Cảm ơn anh/chị đã nhắn tin! Anh/chị vui lòng để lại số điện thoại để chuyên viên tư vấn gửi thông tin chính xác nhất ạ.',
  brief_mau: [
    'Viết bài giới thiệu gói dịch vụ nổi bật tháng này kèm ưu đãi hiện hành',
    'Viết bài so sánh lợi ích giữa các gói giải pháp hiện có cho khách hàng mới',
    'Viết bài thông báo chương trình ưu đãi ngắn hạn và mời khách để lại tin nhắn tư vấn',
  ],
  bat_typing: true,
  bat_gui_anh_bot: true,
  bat_quick_replies: true,
  so_tin_nho: 8,
  che_do_chia_lead: 'can-bang',
  danh_sach_tu_van: [],
  gioi_han_khach: 5,
  phut_tu_tra_ve: 30,
  bat_cham_soc: true,
  bat_kenh_khach: true,
  nhom_tiep_khach: '',
}

export const DEFAULT_SKILLS: TruyenThongSkillRow[] = [
  {
    ma: 'facebook-chuyen-doi',
    ten: 'Facebook · Bài chuyển đổi & tương tác',
    nen_tang: 'facebook',
    mo_ta: 'Tối ưu tỷ lệ bình luận hỏi giá và nhắn tin Messenger cho Fanpage Facebook.',
    huong_dan_ai: 'Viết bài Facebook tự nhiên, mở đầu bằng 1 câu hook đánh trúng nhu cầu thực tế, chia đoạn thoáng có gạch đầu dòng lợi ích rõ ràng, bám 100% số liệu EKG và kết bằng CTA mời bình luận hoặc nhắn tin Messenger nhận ưu đãi.',
    cau_truc: 'Hook 1 dòng → 3 lợi ích cốt lõi → Thông tin giá & ưu đãi EKG → CTA bình luận/nhắn Messenger + 3 hashtag.',
    cta_mac_dinh: 'Bình luận hoặc nhắn tin Messenger ngay để nhận lộ trình chi tiết và giữ suất ưu đãi!',
    do_dai_toi_da: 1400,
    mac_dinh: true,
    hoat_dong: true,
  },
  {
    ma: 'tiktok-ngan-gon',
    ten: 'TikTok · Caption ngắn & Hook 3 giây',
    nen_tang: 'tiktok',
    mo_ta: 'Ngắn gọn, nhịp nhanh, có câu hook 3 giây đầu và caption chuẩn TikTok/Reels.',
    huong_dan_ai: 'Viết caption cực gọn, năng lượng trẻ trung, mở đầu bằng câu hook gây tò mò trong 3 giây đầu, nêu đúng 1–2 điểm đắt giá nhất từ EKG và kết thúc bằng CTA nhắn tin tư vấn. Tối đa 4–6 dòng.',
    cau_truc: 'Hook 3 giây → 2 điểm nổi bật ngắn → CTA inbox + 4 hashtag xu hướng.',
    cta_mac_dinh: 'Nhắn ngay cho kênh để nhận lịch khai giảng & suất ưu đãi tháng này!',
    do_dai_toi_da: 450,
    mac_dinh: false,
    hoat_dong: true,
  },
  {
    ma: 'zalo-oa-cham-soc',
    ten: 'Zalo OA · Tin chăm sóc & ưu đãi khách quen',
    nen_tang: 'zalo',
    mo_ta: 'Lịch sự, súc tích, thân thiện theo chuẩn tin nhắn Zalo Official Account.',
    huong_dan_ai: 'Viết nội dung tin nhắn Zalo OA trang trọng, rõ ràng, cá nhân hóa cách xưng hô (Anh/Chị), trình bày ngắn gọn giá/ưu đãi/chi nhánh từ EKG và hướng dẫn phản hồi trực tiếp SĐT hoặc bấm nút đăng ký.',
    cau_truc: 'Lời chào Anh/Chị → Tóm tắt ưu đãi chính thức → Lịch/Chi nhánh → Hướng dẫn phản hồi đăng ký.',
    cta_mac_dinh: 'Anh/Chị phản hồi trực tiếp tin nhắn này kèm SĐT để chuyên viên giữ suất ưu đãi ạ.',
    do_dai_toi_da: 700,
    mac_dinh: false,
    hoat_dong: true,
  },
]

const str = (v: unknown): string => (v == null ? '' : String(v).trim())

export const clampInt = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : fallback

const strArray = (v: unknown, fallback: string[]): string[] =>
  Array.isArray(v) ? v.map((x) => String(x ?? '').trim()).filter(Boolean) : fallback

const parseConsultants = (v: unknown): NhanVienTuVanCfg[] => {
  if (!Array.isArray(v)) return []
  const out: NhanVienTuVanCfg[] = []
  for (const item of v) {
    if (typeof item === 'string' && item.trim()) {
      out.push({ username: item.trim() })
    } else if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>
      const u = str(rec.username)
      if (!u) continue
      out.push({ username: u, ten: str(rec.ten) || undefined, chiNhanh: str(rec.chiNhanh) || undefined })
    }
  }
  return out
}

export async function docCauHinh(
  gw: GwFn,
  svc: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<TruyenThongCauHinh> {
  const rows = await gw(svc, '/data/truyen_thong_cau_hinh?id=eq.true&limit=1').catch(() => []) as Array<Partial<TruyenThongCauHinh>>
  const row = rows?.[0]
  const cheDo = row?.che_do === 'facebook' ? 'facebook' : 'sandbox'
  const chiaLead: CheDoChiaLead = row?.che_do_chia_lead === 'mac-dinh' || row?.che_do_chia_lead === 'xoay-vong'
    ? row.che_do_chia_lead
    : 'can-bang'
  const soTinNho = typeof row?.so_tin_nho === 'number' && Number.isFinite(row.so_tin_nho)
    ? Math.max(0, Math.min(20, Math.round(row.so_tin_nho)))
    : 8
  return {
    che_do: cheDo,
    page_id: str(row?.page_id) || str(env.FB_PAGE_ID),
    page_name: str(row?.page_name) || str(env.FB_PAGE_NAME) || 'Fanpage chính thức',
    nguon_slug: str(row?.nguon_slug),
    quy_che_ma: str(row?.quy_che_ma) || DEFAULT_CAU_HINH.quy_che_ma,
    quy_trinh_duyet: str(row?.quy_trinh_duyet) || DEFAULT_CAU_HINH.quy_trinh_duyet,
    quy_trinh_khach: str(row?.quy_trinh_khach) || DEFAULT_CAU_HINH.quy_trinh_khach,
    nguoi_nhan_mac_dinh: str(row?.nguoi_nhan_mac_dinh) || DEFAULT_CAU_HINH.nguoi_nhan_mac_dinh,
    giong_van: str(row?.giong_van) || DEFAULT_CAU_HINH.giong_van,
    tu_cam: strArray(row?.tu_cam, DEFAULT_CAU_HINH.tu_cam),
    mau_tra_loi_cong_khai: str(row?.mau_tra_loi_cong_khai) || DEFAULT_CAU_HINH.mau_tra_loi_cong_khai,
    mau_du_phong: str(row?.mau_du_phong) || DEFAULT_CAU_HINH.mau_du_phong,
    brief_mau: strArray(row?.brief_mau, DEFAULT_CAU_HINH.brief_mau),
    bat_typing: row?.bat_typing !== false,
    bat_gui_anh_bot: row?.bat_gui_anh_bot !== false,
    bat_quick_replies: row?.bat_quick_replies !== false,
    so_tin_nho: soTinNho,
    che_do_chia_lead: chiaLead,
    danh_sach_tu_van: parseConsultants(row?.danh_sach_tu_van),
    gioi_han_khach: clampInt(row?.gioi_han_khach, 1, 50, 5),
    phut_tu_tra_ve: clampInt(row?.phut_tu_tra_ve, 5, 720, 30),
    bat_cham_soc: row?.bat_cham_soc !== false,
    bat_kenh_khach: row?.bat_kenh_khach !== false,
    nhom_tiep_khach: str(row?.nhom_tiep_khach),
    cap_nhat_luc: row?.cap_nhat_luc,
    cap_nhat_boi: row?.cap_nhat_boi ?? null,
  }
}

export async function docDanhSachSkill(gw: GwFn, svc: string): Promise<TruyenThongSkillRow[]> {
  const rows = await gw(
    svc,
    '/data/truyen_thong_skill?hoat_dong=eq.true&order=mac_dinh.desc,nen_tang.asc,ma.asc',
  ).catch(() => []) as TruyenThongSkillRow[]
  return Array.isArray(rows) && rows.length ? rows : DEFAULT_SKILLS
}

export function parseGiaVnd(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return Math.round(raw)
  const s = str(raw)
  if (!s) return null
  const unit = /^(\d+(?:[.,]\d+)?)\s*(triệu|trieu|tr|nghìn|nghin|ngàn|ngan|k)\b/iu.exec(s)
  if (unit) {
    const n = Number(unit[1].replace(',', '.'))
    const u = unit[2].toLowerCase()
    const mult = u.startsWith('tr') ? 1_000_000 : 1_000
    return Number.isFinite(n) ? Math.round(n * mult) : null
  }
  const digits = s.replace(/[^\d]/g, '')
  if (!digits) return null
  const n = Number(digits)
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null
}

const fmtVnd = (n: number): string => `${new Intl.NumberFormat('vi-VN').format(Math.round(n))}đ`

const pickField = (row: Record<string, unknown>, keys: readonly string[]): string => {
  for (const k of keys) {
    const val = str(row[k])
    if (val) return val
  }
  return ''
}

export function chuanHoaSanPham(row: Record<string, unknown>, index: number): SanPhamTriThuc {
  const raw: Record<string, string> = {}
  for (const [k, v] of Object.entries(row)) {
    if (v != null && String(v).trim() !== '') raw[k] = String(v).trim()
  }
  const id = pickField(row, ['ma_sp', 'ma_kh', 'ma_dv', 'ma', 'id']) || `row_${index + 1}`
  const ten = pickField(row, ['ten_sp', 'ten_chuong_trinh', 'ten_khoa_hoc', 'ten_dich_vu', 'ten', 'san_pham', 'khoa_hoc']) || id
  const giaRaw = pickField(row, ['gia_ban', 'hoc_phi', 'gia', 'don_gia', 'muc_gia'])
  const gia = parseGiaVnd(giaRaw)
  const giaHienThi = gia ? fmtVnd(gia) : giaRaw
  const uuDai = pickField(row, ['uu_dai', 'khuyen_mai', 'giam_gia'])
  const chiNhanh = pickField(row, ['chi_nhanh', 'co_so', 'dia_diem', 'khu_vuc'])
  const hotline = pickField(row, ['hotline', 'sdt', 'dien_thoai', 'so_dien_thoai'])
  const moTaParts = [
    pickField(row, ['mo_ta', 'ghi_chu', 'lich_khai_giang', 'thoi_luong', 'chi_tiet']),
    pickField(row, ['lich_khai_giang']) && !pickField(row, ['mo_ta']).includes(pickField(row, ['lich_khai_giang']))
      ? `Lịch: ${pickField(row, ['lich_khai_giang'])}`
      : '',
    pickField(row, ['link', 'url', 'website']),
  ].filter(Boolean)
  const moTa = [...new Set(moTaParts)].join(' · ')
  return { id, ten, gia, giaHienThi, uuDai, chiNhanh, hotline, moTa, raw }
}

export async function docSanPhamTuEkg(
  gw: GwFn,
  svc: string,
  nguonSlug: string,
): Promise<{ slug: string; daXacNhanEkg: boolean; items: SanPhamTriThuc[] }> {
  let slug = str(nguonSlug)
  if (!slug) {
    const sources = await gw(
      svc,
      '/data/nguon_ngoai?select=slug,ten&order=doc_luc.desc',
    ).catch(() => []) as Array<{ slug: string; ten?: string }>
    const preferred = sources.find((s) => /san_pham|khoa_hoc|dich_vu|bang_gia|danh_muc/i.test(s.slug))
    slug = preferred?.slug ?? sources[0]?.slug ?? ''
  }
  if (!slug || !SLUG_RE.test(slug)) return { slug: '', daXacNhanEkg: false, items: [] }

  const [rows, regs] = await Promise.all([
    gw(svc, `/data/ngoai_${enc(slug)}?limit=200`).catch(() => []) as Promise<Array<Record<string, unknown>>>,
    gw(svc, `/data/ekg_nguon?view=eq.ngoai_${enc(slug)}&select=trang_thai`).catch(() => []) as Promise<Array<{ trang_thai?: string }>>,
  ])
  const daXacNhanEkg = Boolean(regs.some((r) => r.trang_thai === 'hoat-dong'))
  return {
    slug,
    daXacNhanEkg,
    items: (rows ?? []).map((row, idx) => chuanHoaSanPham(row, idx)),
  }
}

export async function docQuyCheTruyenThong(
  gw: GwFn,
  svc: string,
  ma: string,
): Promise<QuyCheDieu[]> {
  const code = str(ma)
  if (!code) return []
  const headers = await gw(
    svc,
    `/data/quy_che?ma=eq.${enc(code)}&select=ma,phien_ban&limit=1`,
  ).catch(() => []) as Array<{ ma: string; phien_ban: number }>
  const latest = headers?.[0]
  if (!latest) return []
  const clauses = await gw(
    svc,
    `/data/quy_che_dieu?ma=eq.${enc(code)}&phien_ban=eq.${latest.phien_ban}&select=ref,tieu_de,noi_dung&order=thu_tu.asc`,
  ).catch(() => []) as Array<{ ref: string; tieu_de?: string; noi_dung?: string }>
  return (clauses ?? []).map((c) => ({
    ref: str(c.ref),
    tieuDe: str(c.tieu_de),
    noiDung: str(c.noi_dung),
  }))
}

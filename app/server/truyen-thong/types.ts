// SPDX-License-Identifier: Apache-2.0
export type CheDoKenh = 'sandbox' | 'facebook'
export type PhuongAnKey = 'A' | 'B'
export type TrangThaiBai = 'nhap' | 'cho-duyet' | 'da-dang' | 'tu-choi' | 'loi-dang'

export type CheDoChiaLead = 'mac-dinh' | 'can-bang' | 'xoay-vong'
export type GiaiDoanKhach = 'moi-hoi' | 'da-bao-gia' | 'cho-sdt' | 'da-mo-ho-so' | 'da-chot' | 'ngung'
export type NenTangSkill = 'facebook' | 'tiktok' | 'zalo' | 'instagram' | 'linkedin'

export type NhanVienTuVanCfg = {
  username: string
  ten?: string
  chiNhanh?: string
}

export type QuickReplyOption = {
  title: string
  payload: string
  prompt?: string
  contentType?: 'text' | 'user_phone_number'
}

export type TruyenThongSkillRow = {
  ma: string
  ten: string
  nen_tang: NenTangSkill
  mo_ta: string
  huong_dan_ai: string
  cau_truc: string
  cta_mac_dinh: string
  do_dai_toi_da: number
  mac_dinh: boolean
  hoat_dong: boolean
  cap_nhat_luc?: string
}

export type TruyenThongCauHinh = {
  che_do: CheDoKenh
  page_id: string
  page_name: string
  nguon_slug: string
  quy_che_ma: string
  quy_trinh_duyet: string
  quy_trinh_khach: string
  nguoi_nhan_mac_dinh: string
  giong_van: string
  tu_cam: string[]
  mau_tra_loi_cong_khai: string
  mau_du_phong: string
  brief_mau: string[]
  bat_typing?: boolean
  bat_gui_anh_bot?: boolean
  bat_quick_replies?: boolean
  so_tin_nho?: number
  che_do_chia_lead?: CheDoChiaLead
  danh_sach_tu_van?: NhanVienTuVanCfg[]
  gioi_han_khach?: number
  phut_tu_tra_ve?: number
  bat_cham_soc?: boolean
  bat_kenh_khach?: boolean
  nhom_tiep_khach?: string
  cap_nhat_luc?: string
  cap_nhat_boi?: string | null
}

export type SanPhamTriThuc = {
  id: string
  ten: string
  gia: number | null
  giaHienThi: string
  uuDai: string
  chiNhanh: string
  hotline: string
  moTa: string
  raw: Record<string, string>
}

export type KiemSoatLoaiLoi = 'gia-sai' | 'phan-tram-sai' | 'sdt-la' | 'link-la' | 'tu-cam'

export type KiemSoatLoi = {
  loai: KiemSoatLoaiLoi
  giaTri: string
  lyDo: string
  nguon?: string
}

export type KiemSoatTrangThai = 'hop-le' | 'canh-bao' | 'chan'

export type KiemSoatResult = {
  trangThai: KiemSoatTrangThai
  loi: KiemSoatLoi[]
}

export type QuyCheDieu = {
  ref: string
  tieuDe: string
  noiDung: string
}

export type BaiKiemSoatBundle = {
  A: KiemSoatResult
  B: KiemSoatResult
  soLoiDaChan: number
}

export type MediaAttachmentItem = {
  key: string
  loai: 'anh' | 'video'
  mime: string
  ten: string
  nguon: 'upload' | 'ai'
  sha256: string
  kichThuoc: number
}

export type VideoZoomCue = {
  startSec: number
  endSec: number
  focusX: number
  focusY: number
  zoom: number
  nhan: string
  lyDo?: string
}

export type VideoAiMeta = {
  mediaKey: string
  mime: string
  tomTatNoiDung: string
  thoiLuongUocTinh?: number
  cues: VideoZoomCue[]
  batAutoZoom: boolean
  nguonPhanTich: 'gemini' | 'fallback'
}

export type BaiTruyenThongRow = {
  id: string
  brief: string
  nguon_slug: string
  san_pham_ids: string[]
  san_pham_snapshot: SanPhamTriThuc[]
  ban_a: string
  ban_b: string
  phuong_an_chon: PhuongAnKey
  poster_key: string | null
  poster_nguon: 'ai' | 'svg'
  poster_sha256: string | null
  media_items?: MediaAttachmentItem[]
  video_meta?: VideoAiMeta | null
  kiem_soat: BaiKiemSoatBundle
  trang_thai: TrangThaiBai
  che_do: CheDoKenh
  process_instance_id: string | null
  hop_den_seq: number | null
  fb_post_id: string | null
  fb_permalink: string | null
  loi_dang: string | null
  bot_hoat_dong?: boolean
  tao_boi: string
  tao_luc: string
  dang_luc: string | null
  cap_nhat_luc: string
}

export type TuongTacFbRow = {
  id: string
  bai_id: string | null
  external_id: string | null
  loai: 'binh-luan' | 'messenger'
  chieu: 'vao' | 'ra'
  che_do: CheDoKenh
  sender_id: string
  sender_name: string
  noi_dung: string
  phan_hoi: string | null
  kiem_soat_ok: boolean
  canh_bao: KiemSoatLoi[]
  da_xu_ly: boolean
  tao_luc: string
}

export type KhachTuKenhRow = {
  id: string
  bai_id: string | null
  tuong_tac_id: string | null
  sender_id: string
  ho_ten: string
  sdt: string
  san_pham: string
  nhu_cau: string
  che_do: CheDoKenh
  quy_trinh: string
  process_instance_id: string | null
  giai_doan?: GiaiDoanKhach
  nguoi_phu_trach?: string
  chi_nhanh?: string
  so_lan_bam_duoi?: number
  lan_tuong_tac_cuoi?: string
  ghi_chu_nho?: string
  bot_tam_dung?: boolean
  tao_luc: string
}

export type SseBuocMa = 'ekg' | 'quy-che' | 'viet-bai' | 've-anh' | 'kiem-soat' | 'trinh-duyet'
export type BuocAgentMa = SseBuocMa

export type SseBuocEvent = {
  ma: SseBuocMa
  nhan: string
  trangThai: 'dang-chay' | 'xong' | 'loi'
  tomTat: string
  chiTiet?: Record<string, unknown>
}

export type TruyenThongKpi = {
  baiDaDang: number
  khachTuFacebook: number
  loiQuyCheDaChan: number
  tongBinhLuan: number
  tongTinNhan: number
  batKenhKhach: boolean
  khachMoi7Ngay: number
  choNguoi: number
  biChan7Ngay: number
}

export type TrangThaiHoiThoai = 'tu-dong' | 'cho-nguoi' | 'nhan-vien' | 'da-chot'

export type HoiThoaiRow = {
  sender_id: string
  ho_ten: string
  bai_id: string | null
  san_pham: string
  chi_nhanh: string
  che_do: CheDoKenh
  trang_thai: TrangThaiHoiThoai
  nguoi_giu: string
  ly_do_cho: string
  giao_luc: string | null
  khach_nhan_cuoi: string | null
  nv_tra_loi_cuoi: string | null
  nhan_tu_app_fb: boolean
  xin_nhan_boi: string
  dong_y_uu_dai: boolean
  uu_dai_token: string
  tu_choi_cham_soc: boolean
  tao_luc: string
  cap_nhat_luc: string
}

export type TuVanVienRow = {
  username: string
  san_sang: boolean
  cap_nhat_luc?: string
}

export type LoaiChamSoc = 'messenger' | 'uu-dai' | 'goi-dien'
export type TrangThaiChamSoc = 'cho' | 'da-gui' | 'viec' | 'bo-qua' | 'loi' | 'tam-dung'

export type ChamSocBuocRow = {
  id: string
  sender_id: string
  buoc: number
  loai: LoaiChamSoc
  tieu_de: string
  noi_dung: string
  gui_luc: string
  trang_thai: TrangThaiChamSoc
  ket_qua: string
  nguoi_phu_trach: string
  tao_luc?: string
  xu_ly_luc?: string | null
}

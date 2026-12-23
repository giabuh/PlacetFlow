// SPDX-License-Identifier: Apache-2.0
// app/server/dich-vu/types.ts (created in Task 6, extended in 7 and 10)
export type DichVuTomTat = { ma: string; ten: string; moCua: boolean; gioMo: string; gioDong: string; conTuXa: number }
export type TruongCongKhai = {
  id: string; ten: string; kieu: 'string' | 'long' | 'date' | 'enum'; batBuoc: boolean; goiY?: string
  giaTri?: { id: string; ten: string }[]
  caNhan?: { kind?: 'cccd'; chars?: 'digits' | 'alnum'; min?: number; max?: number }
}
export type DichVuChiTiet = DichVuTomTat & { truong: TruongCongKhai[]; tu: { phieu: string; quay: string; nguoiGui: string }; thu?: { challenge: string; bits: number } }
export type PhieuMoi = { so: string; maXem?: string; uuTien: boolean; daCo?: true }   // no maXem when daCo: the token is given once, to the person who took the number
export type TrangThaiPhieu = 'cho' | 'duoc-goi' | 'dang-xu-ly' | 'xong' | 'vang' | 'huy' | 'het-gio' | 'tu-choi'
export type PhieuTrangThai = {
  so: string; dichVu: string; ma: string; trangThai: TrangThaiPhieu; uuTien: boolean; capNhat: string
  quay?: string                 // when duoc-goi
  truoc?: number                // people ahead, when cho
  uocTinhPhut?: number          // when cho and at least 3 tasks of the step were completed today
  buoc?: { ten: string; thu: number; tong: number }   // only when the process has more than one human step
}
export type ManHinh = { goi: { so: string; quay: string; luc: string }[]; capNhat: string }   // latest first, at most 5
export type DangGoi = { taskId: string; so: string | null; tieuDe: string; buoc: string; quay: string; goiLuc: string; goiLai: number; uuTien: boolean; coPhieu: boolean; doiChieu: 'khop' | 'khong-khop' | null; chuyenToi: string[] }
export type HangCho = { nhom: { ma: string; cho: number; uuTien: number }[]; dangGoi: DangGoi | null; cho: { so: string | null; tieuDe: string; uuTien: boolean; taoLuc: string }[] }

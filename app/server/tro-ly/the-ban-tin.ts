// SPDX-License-Identifier: Apache-2.0
// The bulletin as cards for the overview (spec AI làm giúp, K2): one big number, a verdict of at most 12 words and the
// buttons the reader presses. Pure, rules only: numbers and names come from the item's facts; nothing here acts. The item's
// own sentence stays as the card's detail.
import type { BulletinItem, BulletinViewer, TheBanTin, TheBanTinNut } from './types.ts'

const MUC: Record<string, 'chan' | 'luu-y'> = { 'nghiem-trong': 'chan', cao: 'chan', 'trung-binh': 'luu-y' }
// A name in a verdict: at most n words, so the verdict stays at most 12.
// Only words count: a separator such as "-" or "·" is not one, and a cut never ends on a separator.
const isWord = (w: string | undefined): boolean => /[\p{L}\d]/u.test(w as string)
const ten = (s: unknown, n = 4): string => {
  // A note in brackets stays in the detail, never in the verdict.
  const all = String(s ?? '').replace(/\s*\([^)]*\)/g, '').trim().split(/\s+/)
  const kept: string[] = []
  for (const w of all) {
    if (isWord(w) && kept.filter(isWord).length === n) break
    kept.push(w)
  }
  while (kept.length && !isWord(kept.at(-1))) kept.pop()
  return kept.length < all.length ? `${kept.join(' ')}…` : kept.join(' ')
}
const XEM: Record<string, string> = { overdue: 'Xem hồ sơ', budgetRunOut: 'Xem định mức', dataConflict: 'Xem đề xuất sửa', sharedContact: 'Mở nhà cung cấp', warrantySoon: 'Xem tài sản',
  staleFile: 'Tải bản mới', fileUnregistered: 'Đăng ký nguồn', phieuGuiLoi: 'Xem phiếu', phieuQuaHan: 'Xem phiếu', phieuTuChoi: 'Xem phiếu', phieuKhongApDung: 'Xem phiếu' }

type BulletinFacts = {
  count?: number
  step?: string
  process?: string
  days?: number
  daysLeft?: number
  unitName?: string
  concept?: string
  vendor?: string
  sameDepartment?: boolean
  ten?: string
  ma?: string
  nguon?: string
  phongBan?: string
  name?: string
}

function body(item: BulletinItem, viewer: BulletinViewer): { so: number | string | null; nhanSo: string; ketLuan: string; nut: TheBanTinNut[] } {
  const f: BulletinFacts = item.facts ?? {}
  switch (item.code) {
    case 'overdue': return { so: f.count!, nhanSo: 'hồ sơ quá hạn', ketLuan: `${ten(f.step)} · ${ten(f.process)} đang kẹt ${f.days} ngày`,
      nut: [{ ma: 'nhac', nhan: 'Nhắc người duyệt' }, ...(viewer.leader ? [{ ma: 'giao-tam', nhan: 'Giao tạm cho…' }] : [])] }
    case 'budgetRunOut': return { so: f.daysLeft!, nhanSo: 'ngày nữa hết ngân sách', ketLuan: `${ten(f.unitName, 6)} hết ngân sách trước cuối năm`,
      nut: [{ ma: 'hoi', nhan: 'Hỏi trợ lý', cau: `Ngân sách ${f.unitName} còn bao nhiêu, đề nghị nào đang chờ?` }] }
    case 'dataConflict': return { so: f.days! > 0 ? f.days! : 'Mới', nhanSo: f.days! > 0 ? 'ngày chưa sửa' : 'phát hiện hôm nay',
      ketLuan: `${ten(f.concept, 3)} ${ten(f.vendor, 5)} lệch giữa hai ${f.sameDepartment ? 'nguồn' : 'phòng'}`, nut: [] }
    case 'sharedContact': return { so: 1, nhanSo: 'nhà cung cấp cần kiểm tra', ketLuan: `${ten(f.vendor, 5)} trùng liên hệ với nội bộ`,
      nut: [{ ma: 'da-kiem-tra', nhan: 'Đã kiểm tra' }] }
    case 'staleFile': return { so: f.days!, nhanSo: 'ngày chưa cập nhật', ketLuan: `${ten(f.ten, 6)} cần tải bản mới`, nut: [] }
    case 'fileUnregistered': return { so: 1, nhanSo: 'nguồn chưa đăng ký', ketLuan: `${ten(f.ten, 6)} chưa dùng làm căn cứ`, nut: [] }
    case 'phieuGuiLoi': return { so: 1, nhanSo: 'phiếu gửi lỗi', ketLuan: `${f.ma} chưa tới phần mềm ${ten(f.nguon, 5)}`, nut: [] }
    case 'phieuQuaHan': return { so: f.days!, nhanSo: 'ngày chưa khớp', ketLuan: `${f.ma} · ${ten(f.nguon, 5)} chưa cập nhật`, nut: [] }
    case 'phieuTuChoi': return { so: 1, nhanSo: 'phiếu bị từ chối', ketLuan: `${ten(f.phongBan, 4)} giữ giá trị của mình`, nut: [] }
    case 'phieuKhongApDung': return { so: 1, nhanSo: 'phiếu không áp dụng', ketLuan: `${ten(f.phongBan, 4)} không áp dụng ${f.ma}`, nut: [] }
    case 'warrantySoon': return { so: f.days!, nhanSo: 'ngày nữa hết hạn', ketLuan: `${ten(f.name, 7)} sắp hết hạn`, nut: [] }
    default: return { so: null, nhanSo: '', ketLuan: ten(item.text), nut: [] }
  }
}

export function theOf(item: BulletinItem, viewer: BulletinViewer): TheBanTin {
  const b = body(item, viewer)
  const xem: TheBanTinNut[] = item.link ? [{ ma: 'xem', nhan: XEM[item.code] ?? 'Xem', link: item.link }] : []
  return { key: item.key, code: item.code, muc: MUC[item.level] ?? 'ok', so: b.so, nhanSo: b.nhanSo, ketLuan: b.ketLuan,
    nut: [...b.nut, ...xem], canCu: item.path ?? [], chiTiet: item.text }
}

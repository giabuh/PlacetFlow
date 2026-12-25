// SPDX-License-Identifier: Apache-2.0
// The bulletin as rows for the overview: a plain sentence, the details, and the buttons the reader presses, the most useful first.
// Pure, rules only: numbers and names come from the item's facts; nothing here acts. A button is there only when this reader can do
// it and its page opens for them.
import { OVERDUE_HOURS } from '../insights/operations.ts'
import type { BulletinItem, BulletinViewer, TheBanTin, TheBanTinNut } from './types.ts'

const MUC: Record<string, 'chan' | 'luu-y'> = { 'nghiem-trong': 'chan', cao: 'chan', 'trung-binh': 'luu-y' }

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

type BulletinFacts = {
  count?: number
  step?: string
  process?: string
  processKey?: string
  stepKey?: string
  days?: number
  daysLeft?: number
  unitName?: string
  concept?: string
  vendor?: string
  via?: string
  sameDepartment?: boolean
  ten?: string
  nguon?: string
  phongBan?: string
  name?: string
}

// What the reader can do about late reviews: how many of them wait for the reader, whether somebody else can be reminded, whether
// there is anybody to hand them to (ban-tin-routes.ts works it out).
export type ViecTre = { cuaToi: number; nhac: boolean; giaoTam: boolean }
const NONE: ViecTre = { cuaToi: 0, nhac: false, giaoTam: false }

type Body = { so: number | string | null; nhanSo: string; ketLuan: string; chiTiet?: string; nut: TheBanTinNut[] }

function body(item: BulletinItem, viewer: BulletinViewer, viec: ViecTre): Body {
  const f: BulletinFacts = item.facts ?? {}
  // The page behind the item, where this reader may open it.
  const xem = (nhan: string, may = true): TheBanTinNut[] => (item.link && may ? [{ ma: 'xem', nhan, link: item.link }] : [])
  switch (item.code) {
    case 'overdue': {
      const mine = viec.cuaToi >= f.count!
      // Only the late ones, as many as the sentence says. A definition the engine left without its key has no filter of its own on the task page.
      const query: Record<string, string> = UUID.test(f.processKey ?? '') ? { han: 'qua' } : { 'quy-trinh': f.processKey!, buoc: f.stepKey!, han: 'qua' }
      return { so: f.count!, nhanSo: 'hồ sơ quá hạn', chiTiet: `Mỗi hồ sơ này đã chờ quá ${OVERDUE_HOURS / 24} ngày ở bước ${f.step}.`,
        ketLuan: mine ? `${f.count} hồ sơ ${f.process} chờ bạn xử lý, lâu nhất ${f.days} ngày` : `${f.count} hồ sơ ${f.process} chờ ở bước ${f.step}, lâu nhất ${f.days} ngày`,
        nut: [...(viec.cuaToi ? [{ ma: 'xu-ly', nhan: 'Xử lý', link: { route: 'tasks', query } }] : []),
          ...(viec.nhac ? [{ ma: 'nhac', nhan: 'Nhắc người duyệt' }] : []),
          ...(viewer.leader && viec.giaoTam ? [{ ma: 'giao-tam', nhan: 'Giao người khác' }] : []), ...xem('Xem hồ sơ', viewer.leader)] }
    }
    case 'budgetRunOut': return { so: f.daysLeft!, nhanSo: 'ngày nữa hết ngân sách', ketLuan: `Ngân sách ${f.unitName} sẽ hết sau khoảng ${f.daysLeft} ngày`,
      nut: [...xem('Xem ngân sách', viewer.leader), { ma: 'hoi', nhan: 'Hỏi trợ lý', cau: `Ngân sách ${f.unitName} còn bao nhiêu, đề nghị nào đang chờ?` }] }
    case 'dataConflict': return { so: f.days! > 0 ? f.days! : 'Mới', nhanSo: f.days! > 0 ? 'ngày chưa sửa' : 'phát hiện hôm nay',
      ketLuan: `${f.concept} của ${f.vendor} ghi khác nhau ở hai ${f.sameDepartment ? 'nguồn dữ liệu' : 'phòng'}`, nut: xem('Xem chỗ khác nhau') }
    case 'sharedContact': return { so: 1, nhanSo: 'nhà cung cấp cần kiểm tra', ketLuan: `${f.vendor} trùng ${f.via ?? 'thông tin liên hệ'} với hồ sơ nhân sự`,
      nut: [...xem('Xem nhà cung cấp'), { ma: 'da-kiem-tra', nhan: 'Đã kiểm tra' }] }
    case 'staleFile': return { so: f.days!, nhanSo: 'ngày chưa cập nhật', ketLuan: `Tệp ${f.ten} đã ${f.days} ngày chưa cập nhật`, nut: xem('Tải bản mới') }
    case 'fileUnregistered': return { so: 1, nhanSo: 'tệp chưa dùng được', ketLuan: `Tệp ${f.ten} đã tải lên nhưng chưa dùng được`, nut: xem('Xem tệp') }
    case 'phieuGuiLoi': return { so: 1, nhanSo: 'yêu cầu gửi lỗi', ketLuan: `Chưa gửi được yêu cầu sửa dữ liệu tới ${f.nguon}`, nut: xem('Xem yêu cầu') }
    case 'phieuQuaHan': return { so: f.days!, nhanSo: 'ngày chưa xong', ketLuan: `Yêu cầu sửa dữ liệu ${f.nguon} đã ${f.days} ngày chưa xong`, nut: xem('Xem yêu cầu') }
    case 'phieuTuChoi': return { so: 1, nhanSo: 'yêu cầu bị từ chối', ketLuan: `${f.phongBan} không đồng ý sửa dữ liệu của mình`, nut: xem('Xem yêu cầu') }
    case 'phieuKhongApDung': return { so: 1, nhanSo: 'yêu cầu không được nhận', ketLuan: `Phần mềm của ${f.phongBan} không nhận yêu cầu sửa dữ liệu`, nut: xem('Xem yêu cầu') }
    // The lookup page is for the leaders. A head reads all there is to know in the details and can ask for a repair or a new one.
    case 'warrantySoon': return { so: f.days!, nhanSo: 'ngày nữa hết hạn', ketLuan: f.days ? `${f.name} sẽ hết hạn sau ${f.days} ngày` : `${f.name} hết hạn hôm nay`,
      nut: viewer.leader ? xem('Xem tài sản') : [{ ma: 'tao', nhan: 'Tạo đề nghị', link: { route: 'catalog', query: {} } }] }
    default: return { so: null, nhanSo: '', ketLuan: item.text, nut: xem('Xem') }
  }
}

export function theOf(item: BulletinItem, viewer: BulletinViewer, viec: ViecTre = NONE): TheBanTin {
  const b = body(item, viewer, viec)
  const vendor = (item.path ?? []).find((s) => s.node?.startsWith('Vendor:'))?.node
  return { key: item.key, code: item.code, muc: MUC[item.level] ?? 'ok', so: b.so, nhanSo: b.nhanSo, ketLuan: b.ketLuan, ...(vendor && { nhom: vendor }),
    nut: b.nut, canCu: item.path ?? [], chiTiet: b.chiTiet ?? item.text }
}

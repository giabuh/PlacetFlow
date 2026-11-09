// SPDX-License-Identifier: Apache-2.0
// The bulletin as cards for the overview (spec AI làm giúp, K2): one big number, a verdict of at most 12 words and the
// buttons the reader presses. Pure, rules only: numbers and names come from the item's facts; nothing here acts. The item's
// own sentence stays as the card's detail.
const MUC = { 'nghiem-trong': 'chan', cao: 'chan', 'trung-binh': 'luu-y' }
// A name in a verdict: at most n words, so the verdict stays at most 12.
const ten = (s, n = 4) => { const w = String(s ?? '').trim().split(/\s+/); return w.length > n ? `${w.slice(0, n).join(' ')}…` : w.join(' ') }
const XEM = { overdue: 'Xem hồ sơ', budgetRunOut: 'Xem định mức', dataConflict: 'Xem đề xuất sửa', sharedContact: 'Mở nhà cung cấp', warrantySoon: 'Xem tài sản' }

function body(item, viewer) {
  const f = item.facts ?? {}
  switch (item.code) {
    case 'overdue': return { so: f.count, nhanSo: 'hồ sơ quá hạn', ketLuan: `${ten(f.step, 3)} · ${ten(f.process, 3)} đang kẹt ${f.days} ngày`,
      nut: [{ ma: 'nhac', nhan: 'Nhắc người duyệt' }, ...(viewer.leader ? [{ ma: 'giao-tam', nhan: 'Giao tạm cho…' }] : [])] }
    case 'budgetRunOut': return { so: f.daysLeft, nhanSo: 'ngày nữa hết ngân sách', ketLuan: `${ten(f.unitName)} hết ngân sách trước cuối năm`,
      nut: [{ ma: 'hoi', nhan: 'Hỏi trợ lý', cau: `Ngân sách ${f.unitName} còn bao nhiêu, đề nghị nào đang chờ?` }] }
    case 'dataConflict': return { so: f.days > 0 ? f.days : 'Mới', nhanSo: f.days > 0 ? 'ngày chưa sửa' : 'phát hiện hôm nay',
      ketLuan: `${ten(f.concept)} ${ten(f.vendor)} lệch giữa hai phòng`, nut: [] }
    case 'sharedContact': return { so: 1, nhanSo: 'nhà cung cấp cần kiểm tra', ketLuan: `${ten(f.vendor)} trùng liên hệ với nội bộ`,
      nut: [{ ma: 'da-kiem-tra', nhan: 'Đã kiểm tra' }] }
    case 'warrantySoon': return { so: f.days, nhanSo: 'ngày nữa hết hạn', ketLuan: `${ten(f.name)} sắp hết hạn`, nut: [] }
    default: return { so: null, nhanSo: '', ketLuan: ten(item.text), nut: [] }
  }
}

export function theOf(item, viewer) {
  const b = body(item, viewer)
  const xem = item.link ? [{ ma: 'xem', nhan: XEM[item.code] ?? 'Xem', link: item.link }] : []
  return { key: item.key, code: item.code, muc: MUC[item.level] ?? 'ok', so: b.so, nhanSo: b.nhanSo, ketLuan: b.ketLuan,
    nut: [...b.nut, ...xem], canCu: item.path ?? [], chiTiet: item.text }
}

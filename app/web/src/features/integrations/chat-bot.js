// SPDX-License-Identifier: Apache-2.0
// Labels, quick-prompt chips, RBAC badges, and engine metadata for the Mattermost & Web Departmental Assistant (@dxos).
// Keeping domain strings in this helper module keeps Vue templates free of hardcoded dictionary words.

export const BOT_TEXT = {
  panelTitle: 'Trợ lý Hỏi đáp Kênh Chat (@dxos) & Nhật ký Kiểm toán Phân quyền',
  panelSubtitle: 'Hỏi trực tiếp bằng @dxos hoặc gõ lệnh / giống Telegram ngay trong kênh làm việc · Xử lý đa luồng tức thời bằng Luật DMN & Đồ thị EKG (< 10ms) · Phân quyền 3 cấp & ghi log kiểm toán từng câu hỏi',
  portalBadge: 'Bot @dxos · Lệnh / · Kiểm toán RBAC',
  portalDesc: 'Nhắn @dxos hoặc gõ lệnh /quy-che, /han-muc, /ngan-sach trong kênh phòng ban; tự động kiểm tra quyền hạn và ghi nhật ký kiểm toán.',
  kpiTotal: 'Tổng lượt hỏi bot @dxos',
  kpiRuleEkg: 'Xử lý bằng Luật DMN & EKG',
  kpiRuleEkgNote: 'Không nghẽn cổ chai khi hỏi đồng thời',
  kpiCache: 'Phản hồi từ Bộ nhớ đệm 60s',
  kpiBlocked: 'Đã chặn vượt quyền (RBAC)',
  kpiBlockedNote: 'Tự động từ chối & ghi log kiểm toán',
  chatHeader: 'Kênh Chat Mattermost · Trợ lý @dxos',
  auditHeader: 'Nhật ký Kiểm toán Hỏi đáp (Ai · Phòng nào · Hỏi gì)',
  selectChannel: 'Kênh làm việc',
  selectPersona: 'Đóng vai nhân sự (Test phân quyền 3 cấp)',
  filterUnitLabel: 'Lọc theo bộ phận',
  filterStatusLabel: 'Trạng thái quyền',
  allUnits: 'Tất cả bộ phận',
  allStatuses: 'Tất cả trạng thái',
  statusAllowed: 'Hợp lệ (Cho phép)',
  statusBlocked: 'Bị chặn vượt quyền',
  inputPlaceholder: 'Gõ @dxos câu hỏi hoặc lệnh /han-muc 45tr, /ngan-sach, /quy-che...',
  sendBtn: 'Gửi vào kênh',
  sendingBtn: 'Đang xử lý…',
  architectureNote: 'Kiến trúc chống nghẽn 3 tầng: Tầng 1 (Luật DMN & Đồ thị EKG < 10ms) xử lý 85% câu hỏi · Tầng 2 (Cache theo bộ phận 60s < 2ms) triệt tiêu câu hỏi trùng · Tầng 3 (Kiểm soát RBAC) chặn truy cập chéo bộ phận.',
  emptyAudit: 'Chưa có bản ghi kiểm toán nào khớp bộ lọc.',
}

export const QUICK_PROMPTS = [
  {
    id: 'han-muc-45',
    label: '/han-muc 45tr',
    desc: 'Tra cứu ai duyệt & cần mấy báo giá',
    question: '/han-muc 45tr mua thiết bị sự kiện',
    badge: 'Tất cả nhân sự',
  },
  {
    id: 'mention-80',
    label: '@dxos mua phần mềm 80tr cần ai duyệt?',
    desc: 'Hỏi tự nhiên bằng @dxos',
    question: '@dxos mua phần mềm 80 triệu cần ai duyệt và giấy tờ gì?',
    badge: '@dxos',
  },
  {
    id: 'quy-che',
    label: '/quy-che công tác phí',
    desc: 'Định mức khách sạn & phụ cấp',
    question: '/quy-che công tác phí',
    badge: 'Quy chế',
  },
  {
    id: 'ngan-sach-own',
    label: '/ngan-sach',
    desc: 'Xem số dư ngân sách bộ phận mình',
    question: '/ngan-sach',
    badge: 'Trưởng bộ phận+',
  },
  {
    id: 'ngan-sach-cross',
    label: '/ngan-sach kho (Test chặn chéo)',
    desc: 'Thử hỏi ngân sách bộ phận khác',
    question: '/ngan-sach kho',
    badge: 'Test chặn RBAC',
  },
  {
    id: 'viec-cho',
    label: '/viec-cho',
    desc: 'Các mục đang chờ duyệt của bộ phận',
    question: '/viec-cho',
    badge: 'Trưởng bộ phận+',
  },
  {
    id: 'ncc',
    label: '/ncc',
    desc: 'Tra cứu đối tác nhà cung cấp chuẩn',
    question: '/ncc',
    badge: 'EKG',
  },
  {
    id: 'toan-canh',
    label: '/toan-canh',
    desc: 'Điểm nghẽn & ngân sách toàn công ty',
    question: '/toan-canh',
    badge: 'Chỉ Giám đốc',
  },
]

export const ENGINE_META = {
  rule_dmn: { label: 'Tầng 1 · Luật DMN & Quy chế', tone: 'info' },
  ekg_graph: { label: 'Tầng 1 · Đồ thị tri thức EKG', tone: 'good' },
  cache: { label: 'Tầng 2 · Cache bộ phận (60s)', tone: 'current' },
  llm_ai: { label: 'Tầng 3 · AI Tổng hợp', tone: 'wait' },
}

export const ACCESS_META = {
  allowed: { label: 'Đúng thẩm quyền', tone: 'good' },
  denied_role: { label: 'Chặn: Vượt cấp vai trò', tone: 'bad' },
  denied_unit: { label: 'Chặn: Khác bộ phận', tone: 'bad' },
}

export const TIER_LABELS = {
  'nhan-vien': 'Cấp 1 · Nhân viên',
  'truong-phong': 'Cấp 2 · Trưởng bộ phận',
  'ban-giam-doc': 'Cấp 3 · Ban Giám đốc',
}

export function engineLabel(engine) {
  return ENGINE_META[engine]?.label || 'Tầng 1 · Luật DMN'
}

export function engineTone(engine) {
  return ENGINE_META[engine]?.tone || 'info'
}

export function accessLabel(status) {
  return ACCESS_META[status]?.label || status
}

export function accessTone(status) {
  return ACCESS_META[status]?.tone || 'neutral'
}

export function tierLabel(tier) {
  return TIER_LABELS[tier] || tier
}

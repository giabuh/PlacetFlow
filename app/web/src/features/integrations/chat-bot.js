// SPDX-License-Identifier: Apache-2.0
// Labels, scenario buttons, markdown cleaner, and route helpers for the Mattermost @dxos Department Assistant panel.

export const BOT_TEXT = {
  panelTitle: 'Trợ lý Hỏi đáp Kênh Chat @dxos (Mattermost) & Nhật ký Phân quyền',
  panelSubtitle: 'Nhân sự hỏi quy chế, hạn mức, ngân sách ngay trong Mattermost · Tự động kiểm tra quyền theo bộ phận và ghi nhật ký kiểm toán.',
  openMattermost: 'Mở Mattermost (/chat) ↗',
  portalBadge: 'Bot @dxos · Mattermost',
  portalDesc: 'Hỏi quy chế, hạn mức, ngân sách ngay trong kênh Mattermost bằng @dxos hoặc lệnh /; tự động phân quyền theo bộ phận và lưu nhật ký kiểm toán.',
  step1Title: '1. Hỏi trực tiếp trong Mattermost',
  step1Desc: 'Tag @dxos kèm câu hỏi hoặc gõ /han-muc, /quy-che, /ngan-sach, /viec-cho trong kênh bộ phận.',
  step2Title: '2. Phân quyền 3 cấp rõ ràng',
  step2Desc: 'Nhân viên: hỏi quy chế, hạn mức · Trưởng bộ phận: xem ngân sách & việc chờ bộ phận mình · Ban Giám đốc: xem toàn công ty.',
  step3Title: '3. Chống nghẽn & ghi nhật ký',
  step3Desc: 'Trả lời tức thời (< 10ms) từ bảng luật DMN & đồ thị EKG; tự động chặn và ghi log nếu hỏi sang bộ phận khác.',
  kpiTotal: 'Tổng câu hỏi đã nhận',
  kpiAllowed: 'Câu hỏi đúng thẩm quyền',
  kpiBlocked: 'Truy vấn vượt quyền đã chặn',
  leftTitle: 'Hỏi thử trợ lý @dxos & kiểm tra phân quyền',
  selectPersona: 'Chọn tư cách người hỏi để thử quyền hạn:',
  scenarioLabel: 'Hoặc bấm chọn nhanh 1 tình huống mẫu:',
  inputPlaceholder: 'Nhập câu hỏi (VD: @dxos mua thiết bị 45 triệu cần ai duyệt?) hoặc lệnh /han-muc, /ngan-sach...',
  sendBtn: 'Hỏi @dxos',
  sendingBtn: 'Đang trả lời…',
  latestReplyLabel: 'Phản hồi từ trợ lý @dxos',
  rightTitle: 'Nhật ký Kiểm toán Hỏi đáp (Ai · Bộ phận nào · Hỏi gì)',
  filterUnitLabel: 'Bộ phận',
  filterStatusLabel: 'Trạng thái quyền',
  allUnits: 'Tất cả bộ phận',
  allStatuses: 'Tất cả trạng thái',
  statusAllowed: 'Được phép',
  statusBlocked: 'Bị chặn vượt quyền',
  emptyAudit: 'Chưa có câu hỏi nào khớp bộ lọc.',
}

export const QUICK_SCENARIOS = [
  {
    id: 'han-muc-45',
    title: 'Hỏi hạn mức duyệt 45 triệu',
    scope: 'Mọi nhân sự',
    question: '@dxos mua thiết bị sự kiện 45 triệu cần cấp nào duyệt và mấy báo giá?',
  },
  {
    id: 'quy-che',
    title: 'Hỏi định mức công tác phí',
    scope: 'Mọi nhân sự',
    question: '/quy-che công tác phí và khách sạn',
  },
  {
    id: 'ngan-sach-own',
    title: 'Xem ngân sách bộ phận mình',
    scope: 'Trưởng bộ phận+',
    question: '/ngan-sach',
  },
  {
    id: 'ngan-sach-cross',
    title: 'Thử xem ngân sách Kho vận (Chặn chéo)',
    scope: 'Test chặn vượt quyền',
    question: '/ngan-sach kho',
  },
  {
    id: 'toan-canh',
    title: 'Xem điểm nghẽn toàn công ty',
    scope: 'Chỉ Ban Giám đốc',
    question: '/toan-canh',
  },
]

export const ENGINE_META = {
  rule_dmn: { label: 'Bảng luật DMN & Quy chế', tone: 'info' },
  ekg_graph: { label: 'Đồ thị tri thức EKG', tone: 'good' },
  cache: { label: 'Bộ nhớ đệm bộ phận (60s)', tone: 'current' },
  llm_ai: { label: 'AI Tổng hợp', tone: 'wait' },
}

export const ACCESS_META = {
  allowed: { label: 'Được phép', tone: 'good' },
  denied_role: { label: 'Bị chặn: Vượt cấp chức vụ', tone: 'bad' },
  denied_unit: { label: 'Bị chặn: Khác bộ phận', tone: 'bad' },
}

export const TIER_LABELS = {
  'nhan-vien': 'Cấp 1 · Nhân viên',
  'truong-phong': 'Cấp 2 · Trưởng bộ phận',
  'ban-giam-doc': 'Cấp 3 · Ban Giám đốc',
}

export function engineLabel(engine) {
  return ENGINE_META[engine]?.label || 'Bảng luật DMN'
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

// Strip raw Markdown markers (**bold**, *italic*, `code`) so Vue text blocks look clean and readable.
export function cleanMarkdownLine(line) {
  return String(line || '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim()
}

export function parseAnswerLines(answer) {
  const rawLines = String(answer || '')
    .split('\n')
    .map((l) => cleanMarkdownLine(l))
    .filter(Boolean)
  const headline = rawLines[0] || ''
  const bullets = rawLines.slice(1).map((l) => l.replace(/^[-•]\s*/, ''))
  return { headline, bullets }
}

// Fix any legacy route hash so every action button lands on an existing screen in router.js.
export function normalizeActionHref(href) {
  const h = String(href || '').trim()
  if (!h) return '#/quy-trinh'
  if (h.startsWith('#/danh-muc')) return '#/quy-trinh'
  if (h.startsWith('#/cua-toi')) return '#/de-nghi'
  if (h.startsWith('#/van-ban')) return '#/quy-che'
  return h
}

export function actionsForRecord(record) {
  if (record?.access_status && record.access_status !== 'allowed' && record?.accessStatus && record.accessStatus !== 'allowed') {
    return []
  }
  const status = record?.access_status || record?.accessStatus || 'allowed'
  if (status !== 'allowed') return []

  const rawActions = Array.isArray(record?.actions) && record.actions.length ? record.actions : defaultActionsByIntent(record?.intent)
  return rawActions.map((a) => ({
    label: a.label === 'Tạo nháp với số tiền này' ? 'Tạo đề nghị mới' : a.label,
    href: normalizeActionHref(a.href),
  }))
}

function defaultActionsByIntent(intent) {
  switch (intent) {
    case 'han_muc':
    case 'tao_nhap':
      return [
        { label: 'Tạo đề nghị mới', href: '#/quy-trinh' },
        { label: 'Xem trang Quy chế', href: '#/quy-che' },
      ]
    case 'ngan_sach':
    case 'toan_canh':
    case 'ncc':
      return [
        { label: 'Mở Đồ thị tổ chức', href: '#/ban-sao' },
        { label: 'Xem trang Quy chế', href: '#/quy-che' },
      ]
    case 'viec_cho':
    case 'tom_tat':
      return [
        { label: 'Mở Hộp việc cần xử lý', href: '#/viec' },
        { label: 'Mở Hộp đen quyết định', href: '#/hop-den' },
      ]
    case 'de_nghi':
      return [
        { label: 'Mở Đề nghị của tôi', href: '#/de-nghi' },
      ]
    default:
      return [
        { label: 'Xem trang Quy chế', href: '#/quy-che' },
        { label: 'Tạo đề nghị mới', href: '#/quy-trinh' },
      ]
  }
}

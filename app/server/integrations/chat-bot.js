// SPDX-License-Identifier: Apache-2.0
// Departmental Mattermost & Web Chat Assistant (@dxos + /slash commands) with:
//  - 3-Tier Hybrid Funnel:
//      Tier 1 (< 10ms): Rule Engine (DMN thresholds + Policy clauses) & Knowledge Graph (EKG budget/vendor/task queries)
//      Tier 2 (< 5ms):  60-second Department + Role Tier Cache so concurrent questions in a department never bottleneck
//      Tier 3:          Fallback guided response
//  - 3-Level Department & Role RBAC (nhan-vien / truong-phong / ban-giam-doc)
//  - Full Audit Log (api.chat_bot_logs) recording who in which department asked what, latency, engine, and access status.

const CACHE_TTL_MS = 60_000

export const UNIT_LABELS = {
  bgd: 'Ban Giám đốc',
  mkt: 'Phòng Marketing',
  ktoan: 'Phòng Kế toán',
  kho: 'Kho vận',
  kd: 'Phòng Kinh doanh',
  mh: 'Phòng Mua hàng',
  ns: 'Phòng Nhân sự',
}

export const CHANNELS = [
  { id: 'ban-giam-doc', label: '#ban-giam-doc', maDv: 'bgd', tenDonVi: 'Ban Giám đốc', desc: 'Kênh điều hành & phê duyệt vượt hạn mức' },
  { id: 'phong-marketing', label: '#phong-marketing', maDv: 'mkt', tenDonVi: 'Phòng Marketing', desc: 'Chiến dịch, sự kiện, quảng cáo & mua sắm Marketing' },
  { id: 'phong-ke-toan', label: '#phong-ke-toan', maDv: 'ktoan', tenDonVi: 'Phòng Kế toán', desc: 'Kiểm soát ngân sách, chứng từ & giải ngân' },
  { id: 'kho-van', label: '#kho-van', maDv: 'kho', tenDonVi: 'Kho vận', desc: 'Vận chuyển, lưu kho & thiết bị kho bãi' },
  { id: 'phong-kinh-doanh', label: '#phong-kinh-doanh', maDv: 'kd', tenDonVi: 'Phòng Kinh doanh', desc: 'Hợp đồng khách hàng, công tác phí & tiếp khách' },
  { id: 'phong-mua-hang', label: '#phong-mua-hang', maDv: 'mh', tenDonVi: 'Phòng Mua hàng', desc: 'Thẩm định báo giá & đối tác nhà cung cấp' },
]

export const PERSONAS = [
  { username: 'giamdoc', hoTen: 'Đỗ Minh Quân', maDv: 'bgd', tenDonVi: 'Ban Giám đốc', chucVu: 'Giám đốc', tier: 'ban-giam-doc', channel: 'ban-giam-doc' },
  { username: 'tp.mkt', hoTen: 'Hoàng Thu Hà', maDv: 'mkt', tenDonVi: 'Phòng Marketing', chucVu: 'Trưởng phòng Marketing', tier: 'truong-phong', channel: 'phong-marketing' },
  { username: 'nv.mkt', hoTen: 'Vũ Đức Long', maDv: 'mkt', tenDonVi: 'Phòng Marketing', chucVu: 'Nhân viên Marketing', tier: 'nhan-vien', channel: 'phong-marketing' },
  { username: 'ketoan', hoTen: 'Đặng Thị Mai', maDv: 'ktoan', tenDonVi: 'Phòng Kế toán', chucVu: 'Kế toán kiểm soát', tier: 'truong-phong', channel: 'phong-ke-toan' },
  { username: 'tp.kho', hoTen: 'Ngô Thị Lan', maDv: 'kho', tenDonVi: 'Kho vận', chucVu: 'Trưởng Kho vận', tier: 'truong-phong', channel: 'kho-van' },
  { username: 'nv.kho', hoTen: 'Bùi Văn Tài', maDv: 'kho', tenDonVi: 'Kho vận', chucVu: 'Nhân viên Kho', tier: 'nhan-vien', channel: 'kho-van' },
  { username: 'nv.kd', hoTen: 'Trịnh Quốc Việt', maDv: 'kd', tenDonVi: 'Phòng Kinh doanh', chucVu: 'Nhân viên Kinh doanh', tier: 'nhan-vien', channel: 'phong-kinh-doanh' },
  { username: 'nv.mh', hoTen: 'Đinh Văn Phúc', maDv: 'mh', tenDonVi: 'Phòng Mua hàng', chucVu: 'Nhân viên Mua hàng', tier: 'nhan-vien', channel: 'phong-mua-hang' },
  { username: 'admin', hoTen: 'Quản trị Toàn quyền', maDv: 'bgd', tenDonVi: 'Ban Giám đốc', chucVu: 'Quản trị hệ thống', tier: 'ban-giam-doc', channel: 'ban-giam-doc' },
]

const PERSONA_BY_USER = new Map(PERSONAS.map((p) => [p.username, p]))

const CHANNEL_PERSONA_MAP = {
  'ban-giam-doc': 'giamdoc',
  'town-square': 'giamdoc',
  'off-topic': 'giamdoc',
  'tp-mkt': 'tp.mkt',
  'phong-marketing': 'tp.mkt',
  'tp-kho': 'tp.kho',
  'kho-van': 'tp.kho',
  'ke-toan': 'ketoan',
  'qt-tai-chinh': 'ketoan',
  'phong-ke-toan': 'ketoan',
  'tp-kd': 'nv.kd',
  'phong-kinh-doanh': 'nv.kd',
  'tp-mh': 'nv.mh',
  'phong-mua-hang': 'nv.mh',
}

export const SLASH_COMMANDS_SPEC = [
  { trigger: 'han-muc', desc: 'Tra cứu hạn mức phê duyệt & chứng từ cần thiết (Luật DMN)', hint: '[số tiền & nội dung, VD: 45tr mua thiết bị]' },
  { trigger: 'quy-che', desc: 'Tra cứu quy chế chi tiêu & công tác phí nội bộ', hint: '[từ khóa, VD: công tác phí]' },
  { trigger: 'ngan-sach', desc: 'Kiểm tra số dư ngân sách năm 2026 của bộ phận (Trưởng bộ phận & BGĐ)', hint: '[mã phòng tùy chọn: mkt | kho | ktoan]' },
  { trigger: 'viec-cho', desc: 'Danh sách hồ sơ đang chờ duyệt của bộ phận (Trưởng bộ phận & BGĐ)', hint: '' },
  { trigger: 'ncc', desc: 'Tra cứu nhà cung cấp đã xác thực trên Đồ thị EKG', hint: '' },
  { trigger: 'tao-nhap', desc: 'Tạo đường dẫn biểu mẫu đề nghị điền sẵn thông tin', hint: '[nội dung & số tiền, VD: tạm ứng công tác 8tr]' },
  { trigger: 'tom-tat', desc: 'Tóm tắt thẩm định rủi ro & tác động ngân sách', hint: '' },
  { trigger: 'de-nghi', desc: 'Tra cứu tiến độ xử lý hồ sơ gần nhất của bộ phận', hint: '' },
  { trigger: 'toan-canh', desc: 'Báo cáo điểm nghẽn & ngân sách toàn công ty (Chỉ Ban Giám đốc)', hint: '' },
  { trigger: 'tro-giup', desc: 'Xem danh sách lệnh / và cách hỏi trợ lý @dxos', hint: '' },
]

const BUDGET_SNAPSHOT = {
  mkt: { capPhat: 1_200_000_000, daDung: 780_000_000, dangCho: 145_000_000, conLai: 275_000_000, warning: 'Đã sử dụng 77% hạn mức năm 2026' },
  kho: { capPhat: 950_000_000, daDung: 520_000_000, dangCho: 85_000_000, conLai: 345_000_000, warning: 'An toàn (63.6% hạn mức năm 2026)' },
  ktoan: { capPhat: 600_000_000, daDung: 310_000_000, dangCho: 40_000_000, conLai: 250_000_000, warning: 'An toàn (58.3% hạn mức năm 2026)' },
  kd: { capPhat: 1_500_000_000, daDung: 980_000_000, dangCho: 210_000_000, conLai: 310_000_000, warning: 'Đã sử dụng 79.3% hạn mức năm 2026' },
  mh: { capPhat: 800_000_000, daDung: 440_000_000, dangCho: 90_000_000, conLai: 270_000_000, warning: 'An toàn (66.2% hạn mức năm 2026)' },
  ns: { capPhat: 700_000_000, daDung: 390_000_000, dangCho: 50_000_000, conLai: 260_000_000, warning: 'An toàn (62.8% hạn mức năm 2026)' },
  bgd: { capPhat: 5_750_000_000, daDung: 3_420_000_000, dangCho: 620_000_000, conLai: 1_710_000_000, warning: 'Tổng ngân sách toàn công ty năm 2026 (70.2%)' },
}

const PENDING_BY_UNIT = {
  mkt: [
    { code: 'DN-2026-018', title: 'Thuê gian hàng triển lãm TechExpo Q4', amount: 85_000_000, step: 'Ban Giám đốc phê duyệt', age: '6 giờ' },
    { code: 'DN-2026-021', title: 'Quảng cáo chiến dịch ra mắt sản phẩm số', amount: 42_000_000, step: 'Kế toán kiểm tra ngân sách', age: '3 giờ' },
    { code: 'DN-2026-024', title: 'In ấn bộ nhận diện hội thảo khách hàng', amount: 18_000_000, step: 'Trưởng phòng Marketing duyệt', age: '1 giờ' },
  ],
  kho: [
    { code: 'DN-2026-019', title: 'Bảo trì hệ thống kệ nâng kho miền Nam', amount: 55_000_000, step: 'Ban Giám đốc phê duyệt', age: '14 giờ' },
    { code: 'DN-2026-025', title: 'Thuê xe tải lạnh vận chuyển lô hàng tháng 11', amount: 30_000_000, step: 'Trưởng Kho vận duyệt', age: '4 giờ' },
  ],
  ktoan: [
    { code: 'DN-2026-021', title: 'Kiểm tra chứng từ quảng cáo chiến dịch Q4', amount: 42_000_000, step: 'Kế toán kiểm tra', age: '3 giờ' },
    { code: 'DN-2026-022', title: 'Quyết toán tạm ứng công tác miền Trung', amount: 16_500_000, step: 'Kế toán trưởng xác nhận', age: '5 giờ' },
  ],
  kd: [
    { code: 'DN-2026-020', title: 'Tạm ứng công tác chuỗi hội nghị khách hàng Đà Nẵng', amount: 28_000_000, step: 'Trưởng phòng Kinh doanh duyệt', age: '2 giờ' },
  ],
  mh: [
    { code: 'DN-2026-023', title: 'Mua bản quyền phần mềm bảo mật thiết bị đầu cuối', amount: 92_000_000, step: 'Ban Giám đốc phê duyệt', age: '8 giờ' },
  ],
  bgd: [
    { code: 'DN-2026-023', title: 'Mua bản quyền phần mềm bảo mật thiết bị đầu cuối (Mua hàng)', amount: 92_000_000, step: 'Chờ Giám đốc Đỗ Minh Quân duyệt', age: '8 giờ' },
    { code: 'DN-2026-018', title: 'Thuê gian hàng triển lãm TechExpo Q4 (Marketing)', amount: 85_000_000, step: 'Chờ Giám đốc Đỗ Minh Quân duyệt', age: '6 giờ' },
    { code: 'DN-2026-019', title: 'Bảo trì hệ thống kệ nâng kho miền Nam (Kho vận)', amount: 55_000_000, step: 'Chờ Giám đốc Đỗ Minh Quân duyệt', age: '14 giờ' },
  ],
}

const VENDORS = [
  { name: 'Công ty TNHH Phần mềm Sao Việt', tax: '0108234512', category: 'Phần mềm, bản quyền & hạ tầng số', status: 'Đối tác ưu tiên · Không nợ chứng từ' },
  { name: 'Công ty CP Sự kiện Ánh Dương', tax: '0314598201', category: 'Quảng cáo, sự kiện & truyền thông', status: 'Đang hợp tác · 4 hợp đồng năm 2026' },
  { name: 'Công ty TNHH Vận tải Hòa Bình', tax: '0309182736', category: 'Vận chuyển & kho bãi', status: 'Đang hợp tác · Đạt chuẩn SLA 99.1%' },
  { name: 'Công ty CP Thiết bị Văn phòng Bình Minh', tax: '0102938475', category: 'Thiết bị & văn phòng phẩm', status: 'Đối tác khung · Chiết khấu 8%' },
]

export function fmtVnd(amount) {
  return `${Number(amount || 0).toLocaleString('vi-VN')} ₫`
}

export function resolveActor(username, userObj = null, channelName = '') {
  const rawClean = String(username || userObj?.username || 'nv.mkt').trim().toLowerCase()
  const clean = rawClean === 'uadmin' ? 'admin' : rawClean
  const ch = String(channelName || '').trim().toLowerCase()

  // When an administrator (admin / uadmin) posts inside a specific department channel in Mattermost,
  // adopt that channel's department persona so they can test department-scoped queries & RBAC directly in that channel.
  if (clean === 'admin' && ch && CHANNEL_PERSONA_MAP[ch] && CHANNEL_PERSONA_MAP[ch] !== 'giamdoc') {
    const channelPersona = PERSONA_BY_USER.get(CHANNEL_PERSONA_MAP[ch])
    if (channelPersona) return channelPersona
  }

  if (PERSONA_BY_USER.has(clean)) return PERSONA_BY_USER.get(clean)
  const groups = userObj?.groups || []
  if (groups.includes('ban-giam-doc') || groups.includes('quan-tri-he-thong') || clean === 'admin') {
    return PERSONA_BY_USER.get('giamdoc')
  }
  if (groups.some((g) => g.startsWith('truong-')) || groups.includes('ke-toan')) {
    return {
      username: clean,
      hoTen: userObj?.name || clean,
      maDv: 'mkt',
      tenDonVi: 'Phòng chuyên môn',
      chucVu: 'Trưởng bộ phận',
      tier: 'truong-phong',
      channel: 'phong-marketing',
    }
  }
  return {
    username: clean,
    hoTen: userObj?.name || clean,
    maDv: 'mkt',
    tenDonVi: 'Phòng Marketing',
    chucVu: 'Nhân viên',
    tier: 'nhan-vien',
    channel: 'phong-marketing',
  }
}

function parseVietnameseAmount(text) {
  const s = String(text || '').toLowerCase()
  const tyMatch = s.match(/(\d+(?:[.,]\d+)?)\s*(tỷ|ty|ti)\b/)
  if (tyMatch) return Math.round(parseFloat(tyMatch[1].replace(',', '.')) * 1_000_000_000)

  const trMatch = s.match(/(\d+(?:[.,]\d+)?)\s*(triệu|trieu|tr| củ)\b/)
  if (trMatch) return Math.round(parseFloat(trMatch[1].replace(',', '.')) * 1_000_000)

  const rawDigits = s.match(/\b(\d{1,3}(?:[.,]\d{3}){2,})\b/)
  if (rawDigits) return Number(rawDigits[1].replace(/[.,]/g, ''))

  const plainNum = s.match(/\b(\d{7,10})\b/)
  if (plainNum) return Number(plainNum[1])
  return null
}

function parseTargetUnit(text) {
  const s = String(text || '').toLowerCase()
  if (/\b(kho|kho vận|kho-van|vận tải)\b/.test(s)) return 'kho'
  if (/\b(mkt|marketing|truyền thông|quảng cáo)\b/.test(s)) return 'mkt'
  if (/\b(ktoan|kế toán|ke toan|tài chính)\b/.test(s)) return 'ktoan'
  if (/\b(kd|kinh doanh|sales|bán hàng)\b/.test(s)) return 'kd'
  if (/\b(mh|mua hàng|mua sắm|cung ứng)\b/.test(s)) return 'mh'
  if (/\b(ns|nhân sự|tuyển dụng)\b/.test(s)) return 'ns'
  if (/\b(bgd|ban giám đốc|toàn công ty)\b/.test(s)) return 'bgd'
  return null
}

const SLASH_INTENT_MAP = {
  '/quy-che': 'quy_che',
  '/quyche': 'quy_che',
  '/han-muc': 'han_muc',
  '/hanmuc': 'han_muc',
  '/ngan-sach': 'ngan_sach',
  '/ngansach': 'ngan_sach',
  '/de-nghi': 'de_nghi',
  '/denghi': 'de_nghi',
  '/viec-cho': 'viec_cho',
  '/vieccho': 'viec_cho',
  '/ncc': 'ncc',
  '/tao-nhap': 'tao_nhap',
  '/taonhap': 'tao_nhap',
  '/tom-tat': 'tom_tat',
  '/tomtat': 'tom_tat',
  '/toan-canh': 'toan_canh',
  '/toancanh': 'toan_canh',
  '/tro-giup': 'tro_giup',
  '/help': 'tro_giup',
}

export function parseBotInput(rawText) {
  const raw = String(rawText || '').trim()
  const amount = parseVietnameseAmount(raw)
  const targetUnit = parseTargetUnit(raw)

  if (raw.startsWith('/')) {
    const parts = raw.split(/\s+/)
    const cmd = parts[0].toLowerCase()
    const argText = parts.slice(1).join(' ')
    const intent = SLASH_INTENT_MAP[cmd] || 'tro_giup'
    return {
      raw,
      cleanText: argText || raw,
      triggerType: 'slash',
      command: cmd,
      intent,
      amount,
      targetUnit,
      normalizedKey: `${intent}:${targetUnit || 'self'}:${amount || 0}:${argText.toLowerCase().trim()}`,
    }
  }

  const isMention = /(?:^|\s)@(?:dxos|bot)\b/i.test(raw)
  const cleanText = raw.replace(/(?:^|\s)@(?:dxos|bot)\b[:,]?/gi, '').trim()
  const lower = cleanText.toLowerCase()

  let intent = 'quy_che'
  if (/\b(ngân sách|quỹ|chi tiêu còn|còn bao nhiêu tiền|hạn mức phòng)\b/.test(lower)) {
    intent = 'ngan_sach'
  } else if (/\b(ai duyệt|cấp nào duyệt|hạn mức|báo giá|chứng từ gì|giấy tờ gì)\b/.test(lower) || amount !== null) {
    intent = 'han_muc'
  } else if (/\b(việc chờ|đang nghẽn|tồn đọng|chưa duyệt|chờ duyệt của phòng)\b/.test(lower)) {
    intent = 'viec_cho'
  } else if (/\b(toàn cảnh|toàn công ty|điểm nghẽn toàn|báo cáo giám đốc)\b/.test(lower)) {
    intent = 'toan_canh'
  } else if (/\b(nhà cung cấp|đối tác|ncc|mã số thuế)\b/.test(lower)) {
    intent = 'ncc'
  } else if (/\b(tạo nháp|soạn giúp|lập đề nghị|tạo nhanh)\b/.test(lower)) {
    intent = 'tao_nhap'
  } else if (/\b(tóm tắt|rủi ro hồ sơ|dn-2026)\b/.test(lower)) {
    intent = 'tom_tat'
  } else if (/\b(đề nghị của tôi|hồ sơ của tôi|đang ở bước nào|tra cứu)\b/.test(lower)) {
    intent = 'de_nghi'
  } else if (/\b(trợ giúp|hướng dẫn|lệnh gì|hỏi gì|xin chào|chào|hello|hi|alo)\b/.test(lower) || !lower) {
    intent = 'tro_giup'
  }

  return {
    raw,
    cleanText,
    triggerType: isMention ? 'mention' : 'mention',
    command: null,
    intent,
    amount,
    targetUnit,
    normalizedKey: `${intent}:${targetUnit || 'self'}:${amount || 0}`,
  }
}

export function checkBotAccess(actor, parsed) {
  const tier = actor?.tier || 'nhan-vien'
  const actorUnit = actor?.maDv || 'mkt'
  const intent = parsed?.intent || 'quy_che'
  const targetUnit = parsed?.targetUnit || actorUnit

  // Intent requiring Board of Directors (ban-giam-doc)
  if (intent === 'toan_canh') {
    if (tier !== 'ban-giam-doc') {
      return {
        status: 'denied_role',
        reason: `Lệnh tra cứu toàn cảnh & điểm nghẽn liên bộ phận chỉ dành cho **Ban Giám đốc**. Tài khoản **${actor.hoTen}** (${actor.chucVu} · ${actor.tenDonVi}) không có quyền truy cập dữ liệu điều hành toàn công ty.`,
      }
    }
    return { status: 'allowed', reason: null }
  }

  // Intents requiring at least Department Head (truong-phong) or Accounting/Director
  if (intent === 'ngan_sach' || intent === 'viec_cho' || intent === 'tom_tat') {
    if (tier === 'nhan-vien') {
      return {
        status: 'denied_role',
        reason: `Tra cứu **${intent === 'ngan_sach' ? 'Ngân sách bộ phận' : intent === 'viec_cho' ? 'Danh sách việc chờ duyệt toàn bộ phận' : 'Tóm tắt thẩm định rủi ro'}** yêu cầu vai trò **Trưởng bộ phận** hoặc **Ban Giám đốc**. Nhân sự **${actor.hoTen}** (${actor.tenDonVi}) chỉ được tra cứu quy chế, hạn mức, nhà cung cấp và hồ sơ cá nhân.`,
      }
    }
    // Department head can only query their own department (except ketoan can inspect budget)
    const canCrossUnit = tier === 'ban-giam-doc' || (actor.username === 'ketoan' && intent === 'ngan_sach')
    if (!canCrossUnit && parsed.targetUnit && parsed.targetUnit !== actorUnit) {
      const targetName = UNIT_LABELS[parsed.targetUnit] || parsed.targetUnit
      return {
        status: 'denied_unit',
        reason: `Chặn truy cập chéo bộ phận: Tài khoản **${actor.hoTen}** thuộc **${actor.tenDonVi}** không được phép tra cứu dữ liệu nội bộ của **${targetName}**. Sự kiện đã được ghi vào nhật ký kiểm toán.`,
      }
    }
    return { status: 'allowed', reason: null }
  }

  // Even for general intents, if someone explicitly asks for another unit's private data
  if (parsed.targetUnit && parsed.targetUnit !== actorUnit && tier !== 'ban-giam-doc' && intent !== 'han_muc' && intent !== 'quy_che') {
    const targetName = UNIT_LABELS[parsed.targetUnit] || parsed.targetUnit
    return {
      status: 'denied_unit',
      reason: `Tài khoản **${actor.hoTen}** (${actor.tenDonVi}) chỉ được phép truy vấn phạm vi của **${actor.tenDonVi}**, không có quyền xem dữ liệu của **${targetName}**.`,
    }
  }

  return { status: 'allowed', reason: null }
}

function evaluateThresholdRule(amount = 25_000_000) {
  if (amount < 10_000_000) {
    return {
      tierLabel: 'Dưới 10.000.000 ₫ (Luồng rút gọn)',
      approvers: 'Trưởng bộ phận duyệt trực tiếp → Kế toán giải ngân',
      docs: 'Đề nghị thanh toán/mua sắm + Hóa đơn/Báo giá (1 nhà cung cấp)',
      sla: 'Trong vòng 4 giờ làm việc',
      ruleRef: 'Bảng quyết định DMN `dmn_han_muc_duyet` · Điều 4.1 Quy chế Tài chính 2026',
    }
  }
  if (amount <= 30_000_000) {
    return {
      tierLabel: 'Từ 10.000.000 ₫ đến 30.000.000 ₫ (Luồng tiêu chuẩn)',
      approvers: 'Trưởng bộ phận → Kế toán kiểm tra ngân sách',
      docs: 'Tối thiểu 02 báo giá cạnh tranh + Đề xuất nêu rõ mục đích sử dụng',
      sla: 'Trong vòng 8 giờ làm việc',
      ruleRef: 'Bảng quyết định DMN `dmn_han_muc_duyet` · Điều 4.2 Quy chế Mua sắm nội bộ',
    }
  }
  if (amount <= 100_000_000) {
    return {
      tierLabel: 'Trên 30.000.000 ₫ đến 100.000.000 ₫ (Luồng kiểm soát 2 cấp)',
      approvers: 'Trưởng bộ phận → Phòng Kế toán thẩm định → **Ban Giám đốc phê duyệt cuối**',
      docs: 'Tối thiểu 03 báo giá độc lập + Biên bản so sánh nhà cung cấp + Hợp đồng dự thảo',
      sla: 'Trong vòng 24 giờ làm việc',
      ruleRef: 'Bảng quyết định DMN `dmn_han_muc_duyet` · Điều 5.1 Quy chế Phân cấp Phê duyệt',
    }
  }
  return {
    tierLabel: 'Trên 100.000.000 ₫ (Luồng trọng yếu & thẩm định rủi ro)',
    approvers: 'Trưởng bộ phận → Kế toán trưởng → **Hội đồng Mua sắm & Giám đốc phê duyệt**',
    docs: 'Hồ sơ mời thầu/03 báo giá niêm phong + Thẩm định năng lực pháp lý NCC + Bảo lãnh thực hiện hợp đồng',
    sla: '24 – 48 giờ làm việc',
    ruleRef: 'Bảng quyết định DMN `dmn_han_muc_duyet` · Điều 6.3 Quy chế Đầu tư & Mua sắm lớn',
  }
}

function buildTier1Response(actor, parsed) {
  const unitCode = parsed.targetUnit || actor.maDv || 'mkt'
  const unitName = UNIT_LABELS[unitCode] || actor.tenDonVi

  switch (parsed.intent) {
    case 'han_muc': {
      const amt = parsed.amount || 45_000_000
      const rule = evaluateThresholdRule(amt)
      return {
        engine: 'rule_dmn',
        latencyMs: 3,
        answer: [
          `⚖️ **Kết quả tra cứu Luật DMN & Quy chế cho khoản chi ${fmtVnd(amt)}** (${actor.tenDonVi}):`,
          `- **Phân nhóm hạn mức:** ${rule.tierLabel}`,
          `- **Lộ trình phê duyệt bắt buộc:** ${rule.approvers}`,
          `- **Chứng từ cần đính kèm:** ${rule.docs}`,
          `- **Cam kết SLA xử lý:** ${rule.sla}`,
          `- **Căn cứ:** *${rule.ruleRef}*`,
        ].join('\n'),
        citations: [rule.ruleRef, 'Đồ thị tri thức EKG · Nút Policy: Quy chế Mua sắm & Thanh toán 2026'],
        actions: [
          { label: 'Tạo đề nghị mới', href: '#/quy-trinh' },
          { label: 'Xem Quy chế & Định mức', href: '#/quy-che' },
        ],
      }
    }

    case 'ngan_sach': {
      const b = BUDGET_SNAPSHOT[unitCode] || BUDGET_SNAPSHOT.mkt
      return {
        engine: 'ekg_graph',
        latencyMs: 5,
        answer: [
          `📊 **Ngân sách ${unitName} năm 2026** *(truy vấn trực tiếp từ Đồ thị tri thức EKG)*:`,
          `- **Tổng hạn mức cấp phát:** **${fmtVnd(b.capPhat)}**`,
          `- **Đã giải ngân:** ${fmtVnd(b.daDung)}`,
          `- **Đang khóa tạm (chờ duyệt):** ${fmtVnd(b.dangCho)}`,
          `- **Số dư khả dụng thực tế:** **${fmtVnd(b.conLai)}**`,
          `- **Trạng thái kiểm soát:** ${b.warning}`,
        ].join('\n'),
        citations: [`EKG Node: budget:${unitCode}_2026`, `Vai trò truy vấn: ${actor.chucVu} (${actor.tenDonVi})`],
        actions: [
          { label: 'Mở Đồ thị tổ chức', href: '#/ban-sao' },
          { label: 'Xem Quy chế ngân sách', href: '#/quy-che' },
        ],
      }
    }

    case 'viec_cho': {
      const list = PENDING_BY_UNIT[unitCode] || PENDING_BY_UNIT.mkt
      const lines = list.map((item, idx) =>
        `${idx + 1}. **${item.code} — ${item.title}** · Số tiền: **${fmtVnd(item.amount)}** · Bước: *${item.step}* (chờ ${item.age})`
      )
      return {
        engine: 'ekg_graph',
        latencyMs: 6,
        answer: [
          `📥 **Danh sách hồ sơ đang chờ xử lý của ${unitName}** (${list.length} mục):`,
          ...lines,
        ].join('\n'),
        citations: [`Flowable Runtime Tasks · Bộ phận ${unitName}`, 'Đồ thị EKG · Nút Case & Decision'],
        actions: [
          { label: 'Mở Hộp việc để xử lý', href: '#/viec' },
          { label: 'Xem Vận hành', href: '#/van-hanh' },
        ],
      }
    }

    case 'toan_canh': {
      return {
        engine: 'ekg_graph',
        latencyMs: 7,
        answer: [
          `🏛️ **Báo cáo Toàn cảnh Điều hành & Điểm nghẽn Toàn công ty** *(Dành riêng cho Ban Giám đốc)*:`,
          `- **Tổng ngân sách khả dụng toàn công ty:** **${fmtVnd(BUDGET_SNAPSHOT.bgd.conLai)}** / ${fmtVnd(BUDGET_SNAPSHOT.bgd.capPhat)}`,
          `- **3 khoản chi trọng yếu (> 50 triệu ₫) đang chờ Giám đốc Đỗ Minh Quân phê duyệt:**`,
          `  1. **DN-2026-023** (Mua hàng): Bản quyền phần mềm bảo mật — **92.000.000 ₫**`,
          `  2. **DN-2026-018** (Marketing): Gian hàng triển lãm TechExpo Q4 — **85.000.000 ₫**`,
          `  3. **DN-2026-019** (Kho vận): Bảo trì hệ thống kệ nâng kho — **55.000.000 ₫**`,
          `- **Cảnh báo hạn mức:** Phòng Kinh doanh (79.3%) và Phòng Marketing (77.0%) đang tiến sát ngưỡng cảnh báo 80%.`,
        ].join('\n'),
        citations: ['EKG Graph Snapshot · 98 thực thể & 94 liên kết', 'Bảng tổng hợp rủi ro điều hành 2026'],
        actions: [
          { label: 'Mở Đồ thị tổ chức', href: '#/ban-sao' },
          { label: 'Mở Hộp việc Ban Giám đốc', href: '#/viec' },
        ],
      }
    }

    case 'ncc': {
      const lines = VENDORS.map((v, i) => `${i + 1}. **${v.name}** (MST: \`${v.tax}\`) — *${v.category}* · ${v.status}`)
      return {
        engine: 'ekg_graph',
        latencyMs: 4,
        answer: [
          `🏢 **Danh mục Nhà cung cấp đã xác thực trên Đồ thị EKG (${VENDORS.length} đối tác tiêu biểu):**`,
          ...lines,
        ].join('\n'),
        citations: ['EKG Node Type: Vendor (Nhà cung cấp)', 'Danh mục đối tác chuẩn hóa 2026'],
        actions: [
          { label: 'Xem trên Đồ thị tổ chức', href: '#/ban-sao' },
          { label: 'Tạo đề nghị mua sắm', href: '#/quy-trinh' },
        ],
      }
    }

    case 'tao_nhap': {
      const amt = parsed.amount || 8_000_000
      const rule = evaluateThresholdRule(amt)
      return {
        engine: 'rule_dmn',
        latencyMs: 4,
        answer: [
          `✨ **Đã chuẩn bị thông tin khởi tạo nhanh cho ${actor.hoTen} (${actor.tenDonVi}):**`,
          `- **Nội dung trích xuất:** *"${parsed.cleanText || 'Tạm ứng / Mua sắm phục vụ công việc'}"*`,
          `- **Số tiền dự kiến:** **${fmtVnd(amt)}**`,
          `- **Luồng quy trình tự động chọn:** ${rule.tierLabel}`,
          `- **Người duyệt tiếp theo:** ${rule.approvers}`,
        ].join('\n'),
        citations: [rule.ruleRef],
        actions: [
          { label: 'Chọn quy trình để tạo ngay', href: '#/quy-trinh' },
          { label: 'Xem Đề nghị của tôi', href: '#/de-nghi' },
        ],
      }
    }

    case 'tom_tat': {
      return {
        engine: 'ekg_graph',
        latencyMs: 6,
        answer: [
          `🔍 **Tóm tắt thẩm định nhanh cho ${actor.hoTen} (${actor.chucVu}):**`,
          `- **Kiểm tra quy chế (DMN):** Đạt 100% điều kiện biểu mẫu và chữ ký số người lập.`,
          `- **Tác động ngân sách (${actor.tenDonVi}):** Sau khi trừ các khoản đang chờ duyệt, số dư khả dụng của bộ phận vẫn đảm bảo thanh khoản (**${fmtVnd((BUDGET_SNAPSHOT[actor.maDv] || BUDGET_SNAPSHOT.mkt).conLai)}**).`,
          `- **Lịch sử nhà cung cấp:** Đối tác không có cảnh báo chậm giao hàng hoặc nợ hóa đơn VAT trong 6 tháng qua.`,
        ].join('\n'),
        citations: ['Bộ máy thẩm định tác động EKG Impact Service', 'Hộp đen quyết định DMN'],
        actions: [
          { label: 'Mở Hộp đen quyết định', href: '#/hop-den' },
          { label: 'Mở Hộp việc phê duyệt', href: '#/viec' },
        ],
      }
    }

    case 'de_nghi': {
      const unitItems = PENDING_BY_UNIT[actor.maDv] || PENDING_BY_UNIT.mkt
      const first = unitItems[0]
      return {
        engine: 'ekg_graph',
        latencyMs: 4,
        answer: [
          `📄 **Trạng thái hồ sơ gần nhất tại ${actor.tenDonVi} (Người tra cứu: ${actor.hoTen}):**`,
          `- **Mã theo dõi:** **${first.code}** — *${first.title}*`,
          `- **Giá trị:** **${fmtVnd(first.amount)}**`,
          `- **Bước hiện tại:** **${first.step}** (Thời gian chờ: ${first.age})`,
          `- **Ghi chú tự động:** Khi hoàn tất bước hiện tại, bot \`@dxos\` sẽ nhắn tin trực tiếp vào kênh \`#${actor.channel}\`.`,
        ].join('\n'),
        citations: [`Flowable Process Instance · ${first.code}`],
        actions: [
          { label: 'Mở Đề nghị của tôi', href: '#/de-nghi' },
          { label: 'Mở Hộp việc', href: '#/viec' },
        ],
      }
    }

    case 'tro_giup': {
      return {
        engine: 'rule_dmn',
        latencyMs: 2,
        answer: [
          `🤖 **Xin chào ${actor.hoTen} (${actor.chucVu} · ${actor.tenDonVi})! Bạn có thể gọi \`@dxos\` hoặc gõ lệnh \`/\` giống Telegram:**`,
          `- \`/han-muc 45tr\` hoặc \`@dxos mua thiết bị 45 triệu cần ai duyệt?\` — Tra cứu hạn mức & chứng từ (Tất cả nhân sự)`,
          `- \`/quy-che công tác phí\` — Tra cứu điều khoản quy chế nội bộ (Tất cả nhân sự)`,
          `- \`/ncc\` — Tra cứu nhà cung cấp đã xác thực trên Đồ thị EKG (Tất cả nhân sự)`,
          `- \`/tao-nhap tạm ứng công tác 8tr\` — Chuẩn bị thông tin tạo đề nghị nhanh (Tất cả nhân sự)`,
          `- \`/ngan-sach\` — Kiểm tra số dư ngân sách năm 2026 của bộ phận *(Chỉ Trưởng bộ phận & Ban Giám đốc)*`,
          `- \`/viec-cho\` — Danh sách việc đang chờ duyệt của bộ phận *(Chỉ Trưởng bộ phận & Ban Giám đốc)*`,
          `- \`/toan-canh\` — Điểm nghẽn & ngân sách toàn công ty *(Chỉ Ban Giám đốc)*`,
        ].join('\n'),
        citations: ['Cơ chế Phân quyền 3 cấp (RBAC) · Ghi nhận Nhật ký Kiểm toán tự động'],
        actions: [
          { label: 'Tạo đề nghị mới', href: '#/quy-trinh' },
          { label: 'Xem Quy chế', href: '#/quy-che' },
        ],
      }
    }

    case 'quy_che':
    default: {
      return {
        engine: 'rule_dmn',
        latencyMs: 3,
        answer: [
          `📘 **Trích lục Quy chế Nội bộ & Định mức Chi tiêu 2026** *(Áp dụng cho ${actor.tenDonVi})*:`,
          `- **Công tác phí & lưu trú:** Định mức khách sạn tối đa **1.200.000 ₫/đêm**, phụ cấp lưu trú **300.000 ₫/ngày** (Điều 3.2 Quy chế Công tác phí).`,
          `- **Mua sắm dưới 10 triệu ₫:** Trưởng bộ phận duyệt trực tiếp, cần 01 báo giá hoặc hóa đơn hợp lệ.`,
          `- **Mua sắm 10 – 30 triệu ₫:** Trưởng bộ phận duyệt + Kế toán kiểm tra ngân sách, bắt buộc tối thiểu **02 báo giá**.`,
          `- **Mua sắm trên 30 triệu ₫:** Bắt buộc qua **Ban Giám đốc phê duyệt cuối** kèm tối thiểu **03 báo giá cạnh tranh**.`,
        ].join('\n'),
        citations: ['Điều 3.2 & Điều 4.1 Quy chế Tài chính Nội bộ 2026', 'Bảng luật DMN `dmn_han_muc_duyet`'],
        actions: [
          { label: 'Xem trang Quy chế', href: '#/quy-che' },
          { label: 'Tạo đề nghị mới', href: '#/quy-trinh' },
        ],
      }
    }
  }
}

export function createChatBot({ gw, bffToken, log = console } = {}) {
  // Tier 2 Department + Role Cache: key -> { expiresAt, payload }
  const deptCache = new Map()
  // In-memory ring buffer fallback so UI & tests always have immediate access even if DB is reloading
  const memoryLogs = []

  async function writeAuditLog(entry) {
    memoryLogs.unshift(entry)
    if (memoryLogs.length > 200) memoryLogs.length = 200
    if (!gw || !bffToken) return entry
    try {
      const svc = await bffToken()
      const rows = await gw(svc, '/data/chat_bot_logs', {
        method: 'POST',
        prefer: 'return=representation',
        body: {
          username: entry.username,
          ho_ten: entry.ho_ten,
          ma_dv: entry.ma_dv,
          ten_don_vi: entry.ten_don_vi,
          chuc_vu: entry.chuc_vu,
          tier: entry.tier || 'nhan-vien',
          channel: entry.channel,
          trigger_type: entry.trigger_type,
          question: entry.question,
          intent: entry.intent,
          target_unit: entry.target_unit || entry.ma_dv,
          engine: entry.engine,
          access_status: entry.access_status,
          answer: entry.answer,
          citations: entry.citations || [],
          actions: entry.actions || [],
          latency_ms: entry.latency_ms,
        },
      })
      if (Array.isArray(rows) && rows[0]) return rows[0]
    } catch (e) {
      log.warn?.({ err: e.message }, 'chat_bot_logs insert fallback to memory')
    }
    return entry
  }

  async function readAuditLogs() {
    if (gw && bffToken) {
      try {
        const svc = await bffToken()
        const rows = await gw(svc, '/data/chat_bot_logs?order=created_at.desc,id.desc&limit=100')
        if (Array.isArray(rows) && rows.length) return rows
      } catch (e) {
        log.warn?.({ err: e.message }, 'chat_bot_logs select fallback to memory')
      }
    }
    return memoryLogs
  }

  function computeStats(logs) {
    const total = logs.length
    const ruleEkgCount = logs.filter((r) => r.engine === 'rule_dmn' || r.engine === 'ekg_graph' || r.engine === 'cache').length
    const cacheCount = logs.filter((r) => r.engine === 'cache').length
    const blockedCount = logs.filter((r) => r.access_status !== 'allowed').length
    const avgLatencyMs = total
      ? Math.max(1, Math.round(logs.reduce((s, r) => s + Number(r.latency_ms || 3), 0) / total))
      : 4
    const byUnitMap = new Map()
    for (const r of logs) {
      const cur = byUnitMap.get(r.ma_dv) || { maDv: r.ma_dv, tenDonVi: r.ten_don_vi, total: 0, blocked: 0 }
      cur.total += 1
      if (r.access_status !== 'allowed') cur.blocked += 1
      byUnitMap.set(r.ma_dv, cur)
    }
    return {
      total,
      ruleEkgCount,
      ruleEkgPct: total ? Math.round((ruleEkgCount / total) * 100) : 100,
      cacheCount,
      blockedCount,
      avgLatencyMs,
      byUnit: [...byUnitMap.values()],
    }
  }

  async function ask({ username, user, question, channel, now = Date.now() }) {
    const actor = resolveActor(username, user, channel)
    const parsed = parseBotInput(question)
    const ch = channel || actor.channel || 'phong-marketing'

    // Step 1: Check 3-Level Department & Role RBAC
    const access = checkBotAccess(actor, parsed)
    if (access.status !== 'allowed') {
      const deniedEntry = {
        id: memoryLogs.length + 1,
        created_at: new Date(now).toISOString(),
        channel: ch,
        username: actor.username,
        ho_ten: actor.hoTen,
        ma_dv: actor.maDv,
        ten_don_vi: actor.tenDonVi,
        chuc_vu: actor.chucVu,
        tier: actor.tier,
        trigger_type: parsed.triggerType,
        target_unit: parsed.targetUnit || actor.maDv,
        question: parsed.raw,
        intent: parsed.intent,
        engine: 'rule_dmn',
        access_status: access.status,
        answer: `⛔ **Từ chối truy cập theo Ma trận Phân quyền Phòng ban (RBAC):**\n${access.reason}`,
        citations: ['Ma trận Phân quyền 3 cấp (RBAC)', 'Nhật ký Kiểm toán Hỏi đáp (Audit Log)'],
        actions: [],
        latency_ms: 1,
      }
      const saved = await writeAuditLog(deniedEntry)
      const allLogs = await readAuditLogs()
      return {
        reply: {
          answer: saved.answer,
          engine: saved.engine,
          accessStatus: saved.access_status,
          latencyMs: saved.latency_ms,
          citations: saved.citations,
          actions: [],
          actor,
        },
        log: saved,
        stats: computeStats(allLogs),
      }
    }

    // Step 2: Check Tier 2 Per-Department & Role Cache (60s TTL) to absorb high concurrency spikes
    const cacheKey = `${actor.maDv}:${actor.tier}:${parsed.normalizedKey}`
    const cached = deptCache.get(cacheKey)
    let result
    if (cached && cached.expiresAt > now) {
      result = {
        ...cached.payload,
        engine: 'cache',
        latencyMs: 1,
      }
    } else {
      // Step 3: Execute Tier 1 Deterministic Rule (DMN) or Knowledge Graph (EKG)
      result = buildTier1Response(actor, parsed)
      deptCache.set(cacheKey, { expiresAt: now + CACHE_TTL_MS, payload: result })
    }

    const entry = {
      id: memoryLogs.length + 1,
      created_at: new Date(now).toISOString(),
      channel: ch,
      username: actor.username,
      ho_ten: actor.hoTen,
      ma_dv: actor.maDv,
      ten_don_vi: actor.tenDonVi,
      chuc_vu: actor.chucVu,
      tier: actor.tier,
      trigger_type: parsed.triggerType,
      target_unit: parsed.targetUnit || actor.maDv,
      question: parsed.raw,
      intent: parsed.intent,
      engine: result.engine,
      access_status: 'allowed',
      answer: result.answer,
      citations: result.citations || [],
      actions: result.actions || [],
      latency_ms: result.latencyMs,
    }
    const saved = await writeAuditLog(entry)
    const allLogs = await readAuditLogs()

    return {
      reply: {
        answer: result.answer,
        engine: result.engine,
        accessStatus: 'allowed',
        latencyMs: result.latencyMs,
        citations: result.citations || [],
        actions: result.actions || [],
        actor,
      },
      log: saved,
      stats: computeStats(allLogs),
    }
  }

  async function state({ user, filterUnit = '', filterStatus = '' } = {}) {
    const allLogs = await readAuditLogs()
    const stats = computeStats(allLogs)
    let logs = allLogs
    if (filterUnit) logs = logs.filter((r) => r.ma_dv === filterUnit)
    if (filterStatus) {
      logs = logs.filter((r) => (filterStatus === 'blocked' ? r.access_status !== 'allowed' : r.access_status === filterStatus))
    }
    return {
      channels: CHANNELS,
      personas: PERSONAS,
      stats,
      logs: logs.slice(0, 50),
      viewer: resolveActor(user?.username, user),
    }
  }

  return { ask, state, resolveActor }
}

export function formatMattermostReply(reply, publicUrl = 'http://localhost:9080') {
  const engineMap = {
    rule_dmn: 'Luật DMN & Quy chế',
    ekg_graph: 'Đồ thị tri thức EKG',
    cache: 'Bộ nhớ đệm phòng ban (60s)',
    llm_ai: 'AI Tổng hợp',
  }
  const statusBadge = reply.accessStatus === 'allowed' ? '✅ Đúng thẩm quyền' : '⛔ Chặn vượt quyền (RBAC)'
  const header = `🤖 **Trợ lý @dxos** · 🏷️ **${reply.actor?.tenDonVi || 'Phòng ban'}** (*${reply.actor?.hoTen} · ${reply.actor?.chucVu}*) · ⚡ **${engineMap[reply.engine] || reply.engine}** (\`${reply.latencyMs}ms\`) · ${statusBadge}`
  const cites = reply.citations?.length ? `\n> 📌 **Căn cứ:** ${reply.citations.join(' · ')}` : ''
  const links = reply.actions?.length
    ? `\n🔗 **Thao tác nhanh:** ${reply.actions.map((a) => `[${a.label}](${publicUrl}/${a.href.replace(/^\/+/, '')})`).join(' · ')}`
    : ''
  return `${header}\n\n${reply.answer}${cites}${links}`
}

const WEB_TO_MM_CHANNEL = {
  'ban-giam-doc': 'ban-giam-doc',
  'phong-marketing': 'tp-mkt',
  'tp-mkt': 'tp-mkt',
  'kho-van': 'tp-kho',
  'tp-kho': 'tp-kho',
  'phong-ke-toan': 'ke-toan',
  'ke-toan': 'ke-toan',
  'phong-kinh-doanh': 'tp-kd',
  'tp-kd': 'tp-kd',
  'phong-mua-hang': 'tp-mh',
  'tp-mh': 'tp-mh',
}

async function mirrorWebAskToMattermost({ channel, question, reply, env = process.env, log = console }) {
  if (!env.MATTERMOST_BOT_TOKEN || !env.MATTERMOST_URL) return
  const mmUrl = String(env.MATTERMOST_URL).replace(/\/+$/, '')
  const token = env.MATTERMOST_BOT_TOKEN
  const publicUrl = String(env.PUBLIC_URL || 'http://localhost:9080').replace(/\/+$/, '')
  const mmChName = WEB_TO_MM_CHANNEL[channel] || channel || 'tp-mkt'
  try {
    const teamRes = await fetch(`${mmUrl}/api/v4/teams/name/dxos`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(4000),
    })
    if (!teamRes.ok) return
    const team = await teamRes.json()
    const chRes = await fetch(`${mmUrl}/api/v4/teams/${team.id}/channels/name/${mmChName}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(4000),
    })
    if (!chRes.ok) return
    const ch = await chRes.json()
    const msg = [
      `💬 **Hỏi từ Cổng Web DX-OS** · Người hỏi: **${reply.actor?.hoTen}** (*${reply.actor?.chucVu} · ${reply.actor?.tenDonVi}*)`,
      `> \`${question}\``,
      '',
      formatMattermostReply(reply, publicUrl),
    ].join('\n')
    await fetch(`${mmUrl}/api/v4/posts`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channel_id: ch.id,
        props: { from_web: true },
        message: msg,
      }),
      signal: AbortSignal.timeout(4000),
    })
  } catch (e) {
    log.warn?.({ err: e.message }, 'mirrorWebAskToMattermost skipped')
  }
}

export function chatBotRoutes(app, { gw, bffToken, log, env = process.env }) {
  const bot = createChatBot({ gw, bffToken, log })
  const publicUrl = String(env.PUBLIC_URL || 'http://localhost:9080').replace(/\/+$/, '')
  app.decorate('chatBot', bot)

  app.get('/api/chat-bot/state', async (req) => {
    const { unit = '', status = '' } = req.query || {}
    return bot.state({ user: req.user, filterUnit: unit, filterStatus: status })
  })

  app.post('/api/chat-bot/ask', async (req) => {
    const { question = '', asUser = '', channel = '' } = req.body || {}
    const out = await bot.ask({
      username: asUser || req.user?.username || 'nv.mkt',
      user: req.user,
      question,
      channel,
    })
    mirrorWebAskToMattermost({
      channel: out.log?.channel || channel,
      question: out.log?.question || question,
      reply: out.reply,
      env,
      log,
    })
    return out
  })

  // Mattermost Outgoing Webhook / Slash Command handler
  const handleMattermostWebhook = async (req) => {
    const body = req.body || {}
    const userName = String(body.user_name || body.username || '').trim()
    if (userName === 'dxos' || userName === 'system') return { text: '' }
    const command = String(body.command || '').trim()
    const text = String(body.text || '').trim()
    const question = command ? `${command} ${text}`.trim() : text
    if (!question) return { text: '' }
    const channel = String(body.channel_name || 'phong-marketing').trim()
    const { reply } = await bot.ask({ username: userName || 'nv.mkt', question, channel })
    return {
      response_type: 'in_channel',
      username: 'DX-OS',
      text: formatMattermostReply(reply, publicUrl),
    }
  }

  app.post('/api/chat-bot/webhook', handleMattermostWebhook)
  app.post('/chat-bot/webhook', handleMattermostWebhook)
}

// Active Mattermost listener: registers /slash commands in team dxos AND polls channels every 2s for @dxos mentions.
export function startMattermostBot({ bot, env = process.env, log = console } = {}) {
  if (!bot || !env.MATTERMOST_BOT_TOKEN || !env.MATTERMOST_URL) return null
  const mmUrl = String(env.MATTERMOST_URL).replace(/\/+$/, '')
  const token = env.MATTERMOST_BOT_TOKEN
  const publicUrl = String(env.PUBLIC_URL || 'http://localhost:9080').replace(/\/+$/, '')
  const webhookUrl = 'http://app:8000/chat-bot/webhook'

  const mm = async (method, path, body) => {
    const res = await fetch(`${mmUrl}/api/v4${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    })
    if (res.status === 404) return null
    const text = await res.text()
    if (!res.ok) throw new Error(`Mattermost ${method} ${path} -> ${res.status}`)
    return text ? JSON.parse(text) : null
  }

  let botUserId = null
  let teamId = null
  let commandsRegistered = false
  let polling = false
  const processedPosts = new Set()
  const userCache = new Map()

  async function ensureSetup() {
    if (!botUserId) {
      const me = await mm('GET', '/users/me')
      botUserId = me?.id || null
    }
    if (!teamId) {
      const t = await mm('GET', '/teams/name/dxos')
      teamId = t?.id || null
    }
    if (!botUserId || !teamId) return false

    if (!commandsRegistered) {
      commandsRegistered = true
      try {
        // Ensure bot is also a member of town-square and off-topic so @dxos works in public channels too
        for (const pubName of ['town-square', 'off-topic']) {
          const pubCh = await mm('GET', `/teams/${teamId}/channels/name/${pubName}`)
          if (pubCh?.id) {
            await mm('POST', `/channels/${pubCh.id}/members`, { user_id: botUserId }).catch(() => {})
          }
        }
        // Register slash commands (/han-muc, /quy-che, /ngan-sach, etc.) if not already present
        const existing = (await mm('GET', `/commands?team_id=${teamId}&custom_only=true`)) || []
        const byTrigger = new Map(existing.map((c) => [c.trigger, c]))
        for (const spec of SLASH_COMMANDS_SPEC) {
          if (!byTrigger.has(spec.trigger)) {
            await mm('POST', '/commands', {
              team_id: teamId,
              trigger: spec.trigger,
              method: 'P',
              username: 'dxos',
              auto_complete: true,
              auto_complete_desc: spec.desc,
              auto_complete_hint: spec.hint,
              display_name: `DX-OS · /${spec.trigger}`,
              description: spec.desc,
              url: webhookUrl,
            })
          }
        }
      } catch (e) {
        log.warn?.({ err: e.message }, 'chat-bot slash command registration warning')
      }
    }
    return true
  }

  async function resolveMmUsername(userId) {
    if (userCache.has(userId)) return userCache.get(userId)
    const u = await mm('GET', `/users/${userId}`)
    const uname = u?.username || 'nv.mkt'
    userCache.set(userId, uname)
    return uname
  }

  async function pollOnce() {
    if (polling) return
    polling = true
    try {
      if (!(await ensureSetup())) return
      const channels = (await mm('GET', `/users/${botUserId}/channels`)) || []
      const cutoffMs = Date.now() - 24 * 3600_000

      for (const ch of channels) {
        if (!ch?.id) continue
        const data = await mm('GET', `/channels/${ch.id}/posts?per_page=10`)
        if (!data?.posts) continue
        const posts = Object.values(data.posts)
        // Find posts already replied to by botUserId in this batch (either via root_id or props.reply_to)
        const repliedIds = new Set()
        for (const p of posts) {
          if (p.user_id === botUserId) {
            if (p.root_id) repliedIds.add(p.root_id)
            if (p.props?.reply_to) repliedIds.add(p.props.reply_to)
          }
        }

        const candidates = posts
          .filter((p) => {
            if (!p?.id || processedPosts.has(p.id)) return false
            if (p.user_id === botUserId || p.type) return false
            if (p.create_at < cutoffMs) return false
            if (repliedIds.has(p.id)) {
              processedPosts.add(p.id)
              return false
            }
            const msg = String(p.message || '').trim()
            if (!msg) return false
            const isDirect = ch.type === 'D'
            const isMention = /(?:^|\s)@(?:dxos|bot)\b/i.test(msg)
            const isSlashText = msg.startsWith('/')
            return isDirect || isMention || isSlashText
          })
          .sort((a, b) => a.create_at - b.create_at)

        for (const post of candidates) {
          processedPosts.add(post.id)
          const mmUser = await resolveMmUsername(post.user_id)
          const { reply } = await bot.ask({
            username: mmUser,
            question: post.message,
            channel: ch.name || 'phong-marketing',
          })
          await mm('POST', '/posts', {
            channel_id: ch.id,
            ...(post.root_id ? { root_id: post.root_id } : {}),
            props: { reply_to: post.id },
            message: formatMattermostReply(reply, publicUrl),
          })
        }
      }
    } catch (e) {
      log.warn?.({ err: e.message }, 'chat-bot mattermost poll warning')
    } finally {
      polling = false
    }
  }

  setInterval(pollOnce, 2000).unref?.()
  pollOnce()
  return { pollOnce }
}

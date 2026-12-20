// SPDX-License-Identifier: Apache-2.0
// Single source of truth for the web assistant's capabilities, permission/context filtering,
// targeted & general intent recognition, and quick-approval general conditions (Chặng 1).
import { fold, cacSoTien } from './so-tien.ts'
import type { KhaNangDanhSachItem, KhaNangGioiHan, KhaNangItemView, KhaNangNut, KhaNangResponse, PageRef, PhanTichKhaNang, QuyenKhaNang } from './types.ts'

type CapDef = {
  id: string
  nhom: 'thao-tac' | 'tra-cuu'
  ten: string
  moTa: string
  dieuKien: (q: QuyenKhaNang, trang: PageRef | null) => string
  nut: (q: QuyenKhaNang, trang: PageRef | null) => KhaNangNut[]
  duocDung: (q: QuyenKhaNang) => boolean
  lyDoThieuQuyen: string
  aliases: string[]
}

const wordsOf = (text: unknown): string => ` ${fold(String(text ?? '').normalize('NFC')).replace(/[^a-z0-9]+/g, ' ').trim()} `
const has = (w: string, ...phrases: string[]): boolean => phrases.some((p) => w.includes(` ${p} `))

export const DIEU_KIEN_DUYET_NHANH: string[] = [
  'Anh/chị có quyền xử lý hồ sơ ở bước duyệt. Việc xác nhận liên thông được xử lý riêng.',
  'Hồ sơ đã được sàng lọc với nhãn AI sàng lọc: Hợp lệ. Nếu tính tác động bị lỗi hoặc kết quả là Cao/Nghiêm trọng, hồ sơ cần xem riêng.',
  'Khi có số liệu ngân sách, trợ lý loại khoản làm số dư sau duyệt nhỏ hơn 0. Số dư đúng 0 vẫn qua điều kiện này. Khi thiếu số liệu, không khẳng định ngân sách đã đủ.',
  'Người dùng xem danh sách, chọn hồ sơ và xác nhận. Máy chủ kiểm lại quyền và điều kiện ở bước xác nhận.',
]

const SOAN_PROMPT = 'Anh/chị muốn đề nghị việc gì? Có thể nêu món cần mua hoặc dịch vụ và số tiền dự kiến, nếu biết.'
const SOAN_GOI_Y = 'Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu'

const ACTION_PAGES = new Set(['hop-viec', 'ho-so', 'tong-quan'])
const onActionPage = (trang: PageRef | null | undefined): boolean => Boolean(trang && ACTION_PAGES.has(trang.loai))

export const DANH_MUC: CapDef[] = [
  {
    id: 'duyet-nhanh',
    nhom: 'thao-tac',
    ten: 'Duyệt nhanh',
    moTa: 'Tôi lọc hồ sơ trong Hộp việc để anh/chị xem và chọn trước khi xác nhận.',
    dieuKien: (_q, trang) => (onActionPage(trang)
      ? 'Chỉ áp dụng ở bước duyệt cho hồ sơ có AI sàng lọc: Hợp lệ, tác động ngoài Cao/Nghiêm trọng.'
      : 'Mở Hộp việc để lọc hồ sơ bước duyệt có AI sàng lọc: Hợp lệ, tác động ngoài Cao/Nghiêm trọng.'),
    nut: (_q, trang) => [
      onActionPage(trang)
        ? { nhan: 'Xem danh sách duyệt nhanh', loai: 'gui', cau: 'duyệt giúp các hồ sơ hợp lệ' }
        : { nhan: 'Mở Hộp việc', loai: 'mo-trang', trang: 'tasks' },
      { nhan: 'Xem điều kiện', loai: 'gui', cau: 'Khi nào hồ sơ được duyệt nhanh?' },
    ],
    duocDung: (q) => Boolean(q?.coDuyet),
    lyDoThieuQuyen: 'Tài khoản của anh/chị chưa thuộc nhóm duyệt nên không dùng được chức năng duyệt nhanh.',
    aliases: ['duyet nhanh', 'duyet hang loat', 'duyet theo nhom', 'duyet de nghi', 'duyet ho so', 'duyet don', 'duyet phieu', 'phe duyet', 'duyet giup', 'duyet'],
  },
  {
    id: 'soan-de-nghi',
    nhom: 'thao-tac',
    ten: 'Soạn đề nghị',
    moTa: 'Anh/chị mô tả nhu cầu, tôi điền bản nháp để anh/chị kiểm tra rồi gửi.',
    dieuKien: () => '',
    nut: () => [
      { nhan: 'Soạn đề nghị', loai: 'soan', loiHoi: SOAN_PROMPT, goiY: SOAN_GOI_Y },
    ],
    duocDung: (q) => Boolean(q?.coGui),
    lyDoThieuQuyen: 'Tài khoản của anh/chị hiện chưa có quy trình nào được phép gửi đề nghị.',
    aliases: ['soan de nghi', 'tao de nghi', 'lap de nghi', 'gui de nghi', 'viet de nghi', 'soan don', 'tao don', 'lap don', 'lap phieu', 'tao phieu', 'soan phieu', 'dien bieu mau', 'dien giup', 'soan nhap', 'tao ho so', 'soan ho so', 'sua ban nhap', 'chinh ban nhap', 'cap nhat ban nhap', 'sua de nghi da soan'],
  },
  {
    id: 'kiem-tra-chi',
    nhom: 'tra-cuu',
    ten: 'Kiểm tra trước khi chi',
    moTa: 'Kiểm tra ngân sách đơn vị, so giá các lần mua trước và lý do hay bị trả trước khi gửi.',
    dieuKien: () => '',
    nut: () => [{ nhan: 'Thử câu mẫu', loai: 'dien-o', cau: 'Mua 5 laptop khoảng 80 triệu được không?' }],
    duocDung: () => true,
    lyDoThieuQuyen: '',
    aliases: ['kiem tra truoc khi chi', 'kiem tra chi', 'so gia', 'tien le', 'truoc khi chi', 'danh gia khoan chi'],
  },
  {
    id: 'xep-viec',
    nhom: 'thao-tac',
    ten: 'Xếp thứ tự việc chờ duyệt',
    moTa: 'Gợi ý hồ sơ cần xem trước và sắp lại Hộp việc ngay trên màn hình.',
    dieuKien: (_q, trang) => (onActionPage(trang) ? '' : 'Mở Hộp việc để áp dụng thứ tự sắp xếp ngay trên màn hình.'),
    nut: (_q, trang) => [onActionPage(trang)
      ? { nhan: 'Gợi ý thứ tự duyệt', loai: 'gui', cau: 'hôm nay tôi nên duyệt gì trước?' }
      : { nhan: 'Mở Hộp việc', loai: 'mo-trang', trang: 'tasks' }],
    duocDung: (q) => Boolean(q?.coDuyet),
    lyDoThieuQuyen: 'Tài khoản của anh/chị chưa thuộc nhóm duyệt nên không có danh sách việc chờ duyệt để sắp xếp.',
    aliases: ['xep viec', 'xep thu tu', 'sap xep hop viec', 'sap xep viec', 'uu tien viec', 'uu tien ho so', 'nen duyet gi truoc', 'viec nao nen lam truoc', 'uu tien'],
  },
  {
    id: 'soan-y-kien',
    nhom: 'thao-tac',
    ten: 'Soạn ý kiến trả lại hoặc từ chối',
    moTa: 'Soạn sẵn lý do và điền vào ô quyết định để anh/chị sửa rồi tự xác nhận.',
    dieuKien: (_q, trang) => (trang?.loai === 'ho-so'
      ? 'Áp dụng khi bước đang mở có lựa chọn Trả lại hoặc Từ chối.'
      : 'Mở một hồ sơ đang chờ ở bước có lựa chọn Trả lại hoặc Từ chối để dùng.'),
    nut: (_q, trang) => (trang?.loai === 'ho-so' ? [{ nhan: 'Thử soạn yêu cầu bổ sung', loai: 'dien-o', cau: 'Trả lại, thiếu báo giá' }] : []),
    duocDung: (q) => Boolean(q?.coDuyet),
    lyDoThieuQuyen: 'Tài khoản của anh/chị chưa thuộc nhóm duyệt nên không soạn ý kiến quyết định hồ sơ.',
    aliases: ['soan y kien', 'soan cau hoi bo sung', 'tra lai ho so', 'tra lai de nghi', 'yeu cau bo sung', 'tu choi ho so', 'tu choi de nghi', 'soan tra lai', 'soan tu choi', 'tra lai', 'tu choi'],
  },
  {
    id: 'nhac',
    nhom: 'thao-tac',
    ten: 'Nhắc người duyệt hồ sơ quá hạn',
    moTa: 'Lập danh sách bước đang kẹt để anh/chị bấm gửi tin nhắc từng dòng qua Chat.',
    dieuKien: (q) => (q?.chatBat
      ? 'Mỗi người nhận tối đa một tin nhắc mỗi ngày cho cùng một mục.'
      : 'Cần bật Chat nội bộ trên máy chủ mới gửi được tin nhắc.'),
    nut: (q, trang) => {
      if (!q?.chatBat) return []
      return [onActionPage(trang)
        ? { nhan: 'Xem hồ sơ quá hạn để nhắc', loai: 'gui', cau: 'nhắc người duyệt các hồ sơ kẹt' }
        : { nhan: 'Mở Tổng quan', loai: 'mo-trang', trang: 'overview' }]
    },
    duocDung: (q) => Boolean(q?.coNhac),
    lyDoThieuQuyen: 'Chỉ Ban Giám đốc hoặc trưởng đơn vị có quyền nhắc người đang giữ hồ sơ quá hạn.',
    aliases: ['nhac nguoi duyet', 'nhac duyet', 'nhac ho so ket', 'nhac viec qua han', 'hoi duyet', 'nhac nho', 'nhac'],
  },
  {
    id: 'giao-tam',
    nhom: 'thao-tac',
    ten: 'Giao tạm hồ sơ quá hạn',
    moTa: 'Chuẩn bị danh sách hồ sơ đang kẹt và người nhận thay gợi ý để anh/chị xác nhận.',
    dieuKien: (_q, trang) => (onActionPage(trang)
      ? 'Cần chọn người trong danh sách gợi ý và ghi lý do giao tạm.'
      : 'Mở Tổng quan hoặc Hộp việc, chọn người trong danh sách gợi ý và ghi lý do giao tạm.'),
    nut: (_q, trang) => [onActionPage(trang)
      ? { nhan: 'Thử câu mẫu giao tạm', loai: 'dien-o', cau: 'Giao tạm hồ sơ kẹt cho ... vì ...' }
      : { nhan: 'Mở Tổng quan', loai: 'mo-trang', trang: 'overview' }],
    duocDung: (q) => Boolean(q?.coGiaoTam),
    lyDoThieuQuyen: 'Chỉ Ban Giám đốc mới có quyền giao tạm hồ sơ quá hạn.',
    aliases: ['giao tam', 'uy quyen duyet', 'chuyen nguoi duyet thay', 'giao ho so ket'],
  },
  {
    id: 'tra-du-lieu',
    nhom: 'tra-cuu',
    ten: 'Tra chi tiêu, ngân sách và đề nghị',
    moTa: 'Đọc hạn mức, tổng chi theo kỳ hoặc đơn vị và tìm đề nghị kèm nguồn đối chiếu.',
    dieuKien: () => '',
    nut: () => [{ nhan: 'Hỏi ngân sách phòng mình', loai: 'gui', cau: 'Ngân sách phòng mình còn bao nhiêu?' }],
    duocDung: () => true,
    lyDoThieuQuyen: '',
    aliases: ['tra ngan sach', 'xem ngan sach', 'hoi ngan sach', 'tra chi tieu', 'xem chi tieu', 'tra cuu du lieu', 'tra du lieu', 'tim ho so', 'tim de nghi', 'tra dinh muc', 'xem han muc', 'tra cuu'],
  },
  {
    id: 'ly-do-tra-lai',
    nhom: 'tra-cuu',
    ten: 'Xem lý do hay bị trả lại hoặc từ chối',
    moTa: 'Tổng hợp các lý do bị trả lại hoặc từ chối thường gặp kèm hồ sơ ví dụ.',
    dieuKien: () => '',
    nut: () => [{ nhan: 'Hỏi lý do hay bị trả lại', loai: 'gui', cau: 'Vì sao đề nghị hay bị trả lại?' }],
    duocDung: () => true,
    lyDoThieuQuyen: '',
    aliases: ['ly do hay bi tra lai', 'ly do bi tra lai', 'ly do tu choi', 'vi sao hay bi tra', 'thong ke ly do'],
  },
  {
    id: 'hoi-trang',
    nhom: 'tra-cuu',
    ten: 'Giải thích số liệu trên trang đang mở',
    moTa: 'Đọc đúng dữ kiện trên trang hiện tại và dẫn tới vị trí tương ứng bằng nút ↗.',
    dieuKien: (_q, trang) => (trang ? '' : 'Dùng khi đang mở Hộp việc, một hồ sơ cụ thể hoặc Tổng quan.'),
    nut: () => [],
    duocDung: () => true,
    lyDoThieuQuyen: '',
    aliases: ['giai thich so lieu', 'hoi ve trang dang mo', 'cach tinh so lieu', 'doc trang dang mo'],
  },
  {
    id: 'huong-dan',
    nhom: 'tra-cuu',
    ten: 'Hướng dẫn cách dùng hệ thống',
    moTa: 'Chỉ từng bước thao tác và mở đúng trang theo quyền tài khoản.',
    dieuKien: () => '',
    nut: () => [],
    duocDung: () => true,
    lyDoThieuQuyen: '',
    aliases: ['huong dan su dung', 'huong dan cach dung', 'cach dung he thong', 'huong dan'],
  },
]

const BY_ID = new Map(DANH_MUC.map((c) => [c.id, c]))

// Capabilities explicitly outside current web assistant support, so mixed queries answer clearly.
const UNSUPPORTED = [
  {
    id: 'rut-xoa-de-nghi',
    ten: 'Rút hoặc xóa đề nghị đã gửi',
    lyDo: 'Hệ thống hiện chưa có nút rút hoặc xóa đề nghị đã gửi. Anh/chị mở Đề nghị của tôi để xem ai đang giữ và nhờ trả lại hoặc từ chối.',
    aliases: ['rut de nghi', 'rut lai de nghi', 'huy de nghi', 'xoa de nghi', 'xoa ho so', 'huy ho so', 'rut ho so', 'thu hoi de nghi'],
  },
  {
    id: 'tu-gui-tu-duyet',
    ten: 'Tự gửi đề nghị hoặc tự duyệt thay',
    lyDo: 'Trợ lý chỉ chuẩn bị danh sách hoặc bản nháp; anh/chị luôn xem lại rồi tự bấm xác nhận hoặc Gửi.',
    aliases: ['tu gui de nghi', 'gui de nghi thay', 'gui thay toi', 'tu dong gui', 'tu dong duyet', 'tu duyet thay', 'duyet thay toi'],
  },
  {
    id: 'tra-ca-nhan',
    ten: 'Tra thông tin cá nhân của từng nhân viên',
    lyDo: 'Trợ lý không tra cứu thông tin cá nhân hay thu nhập của một người cụ thể.',
    aliases: ['thong tin ca nhan', 'luong nhan vien', 'so dien thoai nhan vien', 'email nhan vien'],
  },
  {
    id: 'tu-nhan-khach',
    ten: 'Tự nhắn khách thay tư vấn viên',
    lyDo: 'Chỉ gợi ý câu trả lời, tư vấn viên xem và bấm gửi.',
    aliases: [
      'tu nhan khach thay tu van vien',
      'tu nhan khach',
      'nhan khach thay',
      'tu gui tin cho khach',
      'gui tin nhan thay tu van vien',
      'tra loi khach thay',
      'tu tra loi khach',
      'nhan tin cho khach thay',
    ],
  },
  {
    id: 'xem-hoi-thoai-ngoai-nhom',
    ten: 'Xem hội thoại của khách ngoài nhóm được giao',
    lyDo: 'Mỗi tư vấn viên chỉ xem khách thuộc nhóm của mình hoặc khách chưa có người phụ trách.',
    aliases: [
      'xem hoi thoai cua khach ngoai nhom duoc giao',
      'xem hoi thoai cua khach ngoai nhom',
      'xem hoi thoai ngoai nhom',
      'xem hoi thoai nhom khac',
      'xem tin nhan khach nhom khac',
      'doc hoi thoai nhom khac',
      'xem khach cua nhom khac',
    ],
  },
]

// Global channel limits surfaced in the general capability card (Spec 4.7).
export const GIOI_HAN_KENH_KHACH: KhaNangGioiHan[] = UNSUPPORTED
  .filter((u) => u.id === 'tu-nhan-khach' || u.id === 'xem-hoi-thoai-ngoai-nhom')
  .map(({ id, ten, lyDo }) => ({ id, ten, lyDo }))

// Page-aware ordering for "Bạn làm được gì?" (top 3 shown first, rest behind "Xem thêm N chức năng").
const RANK: Record<string, string[]> = {
  'hop-viec': ['duyet-nhanh', 'xep-viec', 'soan-de-nghi', 'kiem-tra-chi', 'nhac', 'soan-y-kien', 'tra-du-lieu', 'giao-tam', 'hoi-trang', 'ly-do-tra-lai', 'huong-dan'],
  'ho-so': ['soan-y-kien', 'hoi-trang', 'duyet-nhanh', 'soan-de-nghi', 'kiem-tra-chi', 'xep-viec', 'tra-du-lieu', 'nhac', 'giao-tam', 'ly-do-tra-lai', 'huong-dan'],
  'tong-quan': ['tra-du-lieu', 'hoi-trang', 'nhac', 'giao-tam', 'duyet-nhanh', 'soan-de-nghi', 'kiem-tra-chi', 'xep-viec', 'ly-do-tra-lai', 'soan-y-kien', 'huong-dan'],
  default: ['soan-de-nghi', 'kiem-tra-chi', 'tra-du-lieu', 'duyet-nhanh', 'xep-viec', 'ly-do-tra-lai', 'nhac', 'giao-tam', 'soan-y-kien', 'hoi-trang', 'huong-dan'],
}

// Signals of general capability questions ("Bạn làm được gì?").
const GENERAL_PHRASES = [
  'lam duoc gi', 'lam duoc nhung gi', 'lam duoc viec gi', 'lam duoc nhung viec gi', 'lam gi duoc',
  'giup duoc gi', 'giup gi duoc', 'giup toi duoc gi', 'giup duoc nhung gi', 'giup duoc viec gi', 'giup duoc nhung viec gi',
  'giup toi duoc nhung gi', 'giup toi duoc viec gi', 'giup toi duoc nhung viec gi',
  'ho tro duoc gi', 'ho tro gi duoc', 'ho tro nhung gi', 'ho tro nhung viec gi', 'ho tro viec gi',
  'ho tro duoc nhung gi', 'ho tro duoc viec gi', 'ho tro duoc nhung viec gi',
  'co nhung chuc nang nao', 'co chuc nang gi', 'chuc nang cua ban', 'biet lam gi', 'lam nhung gi', 'co the lam gi',
]
const CONDITION_WORDS = ['khi nao', 'dieu kien', 'tieu chi', 'the nao moi', 'nhu the nao moi', 'dat dieu kien']
const CAPABILITY_FRAME = ['co the', 'duoc khong', 'duoc ko', 'khong', 'co giup', 'giup toi', 'ho tro', 'co lam', 'biet']
const NEG_PREFIX = /(?:^|[\s,;])(?:khong|ko|dung|bo qua|khong can|khong phai|tru|chua can)\s+$/
const STRICT_REF = / (ho so nay|de nghi nay|khoan nay|don nay) /
const SPECIFIC_REF = / (ho so nay|de nghi nay|viec nay|khoan nay|don nay) /
const LIVE_LIST_ASK = / (viec nao|ho so nao|de nghi nao|co ho so nao|co viec nao|bao nhieu|nhung ho so nao|cac ho so nao) /
const APPROVAL_COMMAND = / (hop le|cac ho so|may ho so|nhung ho so|tat ca|duyet het|duyet loat|duoi \d|tren \d|tu \d) /
const CONCRETE_SPEND = / (mua|thue|tam ung|thanh toan|dat|sua|in|to chuc) /
const SMALL_TALK_OTHER = / (doanh thu|loi nhuan|thoi tiet|gia vang|chung khoan) /
const AMBIGUOUS_HELP = ['co the giup', 'giup duoc toi', 'giup toi xu ly', 'ho tro toi duoc khong', 'giup toi duoc khong']

type MentionHit = { id: string; kind: 'cap' | 'unsup'; alias: string; start: number; negated: boolean }

// Match all occurrences of aliases from a list of items, longest alias first, non-overlapping, returning ordered hits.
function scanMentions(rawText: unknown): { hits: MentionHit[]; clean: string } {
  const f = fold(String(rawText ?? '').normalize('NFC'))
  const clean = f.replace(/[^a-z0-9,;.]+/g, ' ').replace(/\s+/g, ' ').trim()
  const padded = ` ${clean} `
  const candidates: Array<{ id: string; kind: 'cap' | 'unsup'; alias: string }> = []
  for (const c of DANH_MUC) {
    for (const a of c.aliases) candidates.push({ id: c.id, kind: 'cap', alias: a })
  }
  for (const u of UNSUPPORTED) {
    for (const a of u.aliases) candidates.push({ id: u.id, kind: 'unsup', alias: a })
  }
  candidates.sort((a, b) => b.alias.length - a.alias.length)

  const used = new Array<boolean>(padded.length).fill(false)
  const hits: MentionHit[] = []
  for (const cand of candidates) {
    const re = new RegExp(`(?<![a-z0-9])${cand.alias}(?![a-z0-9])`, 'g')
    let m: RegExpExecArray | null
    while ((m = re.exec(padded)) !== null) {
      const start = m.index
      const end = start + m[0].length
      let overlap = false
      for (let i = start; i < end; i++) if (used[i]) { overlap = true; break }
      if (overlap) continue
      for (let i = start; i < end; i++) used[i] = true
      const before = padded.slice(Math.max(0, start - 20), start)
      const negated = NEG_PREFIX.test(before)
      hits.push({ ...cand, start, negated })
    }
  }
  hits.sort((a, b) => a.start - b.start)
  return { hits, clean }
}

// Classify whether a user message asks about assistant capabilities or quick-approval general conditions.
// Returns null for real data queries, concrete drafting requests, or actual approval/inbox commands.
export function nhanKhaNang(text: unknown, _trang: PageRef | { loai: string } | null = null): PhanTichKhaNang | null {
  const raw = String(text ?? '').normalize('NFC').trim()
  if (!raw || raw.startsWith('/')) return null
  const w = wordsOf(raw)
  const tokenCount = w.trim().split(' ').filter(Boolean).length
  if (tokenCount < 2 || tokenCount > 45) return null
  if (SMALL_TALK_OTHER.test(w)) return null

  // 1) Quick-approval general condition ("Khi nào hồ sơ được duyệt nhanh?", "Điều kiện duyệt nhanh là gì?").
  // Must NOT hijack specific-task questions ("Hồ sơ này có duyệt nhanh được không?") or live inbox queries ("Việc nào duyệt nhanh được?").
  if (has(w, 'duyet nhanh', 'duyet hang loat', 'duyet theo nhom')
    && has(w, ...CONDITION_WORDS)
    && !SPECIFIC_REF.test(w)
    && !LIVE_LIST_ASK.test(w)) {
    return { loai: 'dieu-kien-duyet-nhanh' }
  }

  // Never hijack concrete spending/drafting inputs ("Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu", "Mua 5 laptop khoảng 80 triệu được không?").
  if (CONCRETE_SPEND.test(w) && (cacSoTien(raw).length > 0 || /\d/.test(w))) return null

  // Never hijack real approval commands with criteria or explicit batch group ("duyệt giúp mấy hồ sơ hợp lệ được không", "duyệt giúp các hồ sơ hợp lệ dưới 5 triệu được không?").
  if (APPROVAL_COMMAND.test(w) && has(w, 'duyet')) return null

  // Never hijack specific-page or live-data questions ("Hồ sơ này...", "Việc nào duyệt nhanh được?", "Ngân sách phòng mình còn bao nhiêu?").
  if (STRICT_REF.test(w) || LIVE_LIST_ASK.test(w)) return null

  // 2) General capability question ("Bạn làm được gì?", "Trợ lý giúp được những việc gì?").
  if (has(w, ...GENERAL_PHRASES) && !SPECIFIC_REF.test(w)) {
    // Only treat as general when the user did NOT ask about a specific concrete spending action ("phải làm gì để mua...").
    if (!CONCRETE_SPEND.test(w)) return { loai: 'tong-quat' }
  }

  // 3) Targeted capability inquiry (1, 2, 3+ functions, synonyms, unaccented, reordered, duplicated, negated, or mixed with unsupported).
  const { hits } = scanMentions(raw)
  const capHits = hits.filter((h) => h.kind === 'cap')
  const unsupHits = hits.filter((h) => h.kind === 'unsup')

  // Never hijack specific-item questions using "việc này" when a capability/data word is present ("Việc này có duyệt nhanh được không?").
  if (SPECIFIC_REF.test(w)) {
    if (has(w, ...AMBIGUOUS_HELP) && !capHits.length && !unsupHits.length && !CONCRETE_SPEND.test(w) && !has(w, 'ngan sach', 'chi tieu', 'vuot', 'dinh muc')) {
      return { loai: 'mo-ho' }
    }
    return null
  }

  const hasNegationPattern = /(?:^| )chi /.test(w) && hits.some((h) => h.negated)
  const isCapabilityAsk = has(w, 'co the', 'duoc khong', 'duoc ko', 'ho tro duoc', 'giup duoc', 'lam duoc')
    || (/\?\s*$/.test(raw) && has(w, ...CAPABILITY_FRAME) && (capHits.length + unsupHits.length >= 1))
    || (has(w, 'ban', 'tro ly') && has(w, 'co', 'giup', 'ho tro') && has(w, 'khong', 'ko', 'duoc khong', 'duoc ko'))
    || hasNegationPattern

  if (isCapabilityAsk && (capHits.length + unsupHits.length >= 1)) {
    // Guard against real single-action commands disguised with "giúp tôi" / "không" (e.g., "trả lại thiếu báo giá giúp tôi", "nhắc giúp trưởng phòng", "giao tạm cho Hà").
    if (capHits.length === 1 && unsupHits.length === 0 && !hasNegationPattern) {
      const only = capHits[0]
      if (only.id === 'soan-y-kien' && has(w, 'thieu', 'vi', 'do', 'bao gia', 'hoa don', 'chu ky', 'vuot ngan sach')) return null
      if (only.id === 'giao-tam' && has(w, 'cho', 'vi', 'do', 'ly do')) return null
      if (only.id === 'nhac' && has(w, 'ket', 'qua han', 'truong phong', 'mua sam', 'tam ung') && !has(w, 'co the', 'duoc khong', 'duoc ko')) return null
      if (only.id === 'xep-viec' && !has(w, 'co the', 'duoc khong', 'duoc ko')) return null
      if (only.id === 'duyet-nhanh' && !has(w, 'co the', 'duoc khong', 'duoc ko', 'ban')) return null
      if (only.id === 'tra-du-lieu' && !has(w, 'co the', 'duoc khong', 'duoc ko', 'ban', 'tro ly')) return null
      if (only.id === 'huong-dan' && !has(w, 'co the', 'duoc khong', 'duoc ko', 'ban', 'tro ly')) return null
    }
    // Also guard concrete drafting with a named item ("Soạn đề nghị mua 2 máy in...").
    if (CONCRETE_SPEND.test(w) && capHits.every((h) => h.id === 'soan-de-nghi' || h.id === 'kiem-tra-chi') && unsupHits.length === 0 && !has(w, 'co the')) {
      return null
    }

    const muc: string[] = []
    const loaiTru: string[] = []
    const ngoai: string[] = []
    const thuTu: Array<{ loai: 'cap' | 'unsup'; id: string }> = []
    const seenCap = new Set<string>()
    const seenNeg = new Set<string>()
    const seenUnsup = new Set<string>()
    for (const h of hits) {
      if (h.kind === 'cap') {
        if (h.negated) {
          if (!seenNeg.has(h.id)) { seenNeg.add(h.id); loaiTru.push(h.id) }
        } else if (!seenCap.has(h.id)) {
          seenCap.add(h.id)
          muc.push(h.id)
          thuTu.push({ loai: 'cap', id: h.id })
        }
      } else if (!h.negated && !seenUnsup.has(h.id)) {
        seenUnsup.add(h.id)
        ngoai.push(h.id)
        thuTu.push({ loai: 'unsup', id: h.id })
      }
    }
    // Remove any item explicitly negated elsewhere in the same sentence ("Chỉ soạn đề nghị, không duyệt").
    const finalMuc = muc.filter((id) => !seenNeg.has(id))
    const finalThuTu = thuTu.filter((x) => !(x.loai === 'cap' && seenNeg.has(x.id)))
    if (finalMuc.length || ngoai.length) {
      return { loai: 'chi-dinh', muc: finalMuc, ngoai, loaiTru, thuTu: finalThuTu }
    }
  }

  // 4) Ambiguous capability inquiry ("Bạn có thể giúp tôi xử lý việc này được không?", "Bạn giúp được tôi không?").
  if (has(w, ...AMBIGUOUS_HELP) && !capHits.length && !unsupHits.length && !CONCRETE_SPEND.test(w)) {
    return { loai: 'mo-ho' }
  }

  return null
}

function itemView(cap: CapDef, quyen: QuyenKhaNang, trang: PageRef | null): KhaNangItemView {
  return {
    id: cap.id,
    nhom: cap.nhom,
    ten: cap.ten,
    moTa: cap.moTa,
    dieuKien: cap.dieuKien(quyen, trang) || '',
    nut: cap.nut(quyen, trang),
  }
}

export function traLoiKhaNang(phanTich: PhanTichKhaNang, { quyen = {}, trang = null }: { quyen?: QuyenKhaNang; trang?: PageRef | null } = {}): KhaNangResponse {
  const q = { coGui: Boolean(quyen.coGui), coDuyet: Boolean(quyen.coDuyet), coNhac: Boolean(quyen.coNhac), coGiaoTam: Boolean(quyen.coGiaoTam), chatBat: Boolean(quyen.chatBat) }

  if (phanTich.loai === 'dieu-kien-duyet-nhanh') {
    const nut: KhaNangNut[] = q.coDuyet
      ? [onActionPage(trang)
        ? { nhan: 'Xem danh sách duyệt nhanh', loai: 'gui', cau: 'duyệt giúp các hồ sơ hợp lệ' }
        : { nhan: 'Mở Hộp việc', loai: 'mo-trang', trang: 'tasks' }]
      : []
    const text = 'Một hồ sơ được đưa vào danh sách duyệt nhanh khi đáp ứng đủ các điều kiện sau:'
    return {
      answer: { text, by: 'tro-ly' },
      khaNang: {
        loai: 'dieu-kien-duyet-nhanh',
        dieuKien: [...DIEU_KIEN_DUYET_NHANH],
        nut,
        ghiChuQuyen: q.coDuyet ? '' : 'Tài khoản của anh/chị hiện chưa thuộc nhóm duyệt.',
      },
    }
  }

  if (phanTich.loai === 'tong-quat') {
    const order = RANK[trang?.loai!] ?? RANK.default
    const allowed = order
      .map((id) => BY_ID.get(id))
      .filter((c) => c && c.duocDung(q))
      .map((c) => itemView(c!, q, trang))
    const text = allowed.length
      ? 'Với tài khoản và màn hình hiện tại, tôi có thể hỗ trợ anh/chị các việc sau:'
      : 'Tài khoản hiện tại chỉ dùng được các chức năng tra cứu cơ bản.'
    return {
      answer: { text, by: 'tro-ly' },
      khaNang: {
        loai: 'tong-quat',
        macDinh: 3,
        muc: allowed,
        gioiHan: [...GIOI_HAN_KENH_KHACH],
      },
    }
  }

  if (phanTich.loai === 'mo-ho') {
    const goiY = [
      ...(q.coDuyet ? ['Duyệt nhanh hồ sơ hợp lệ', 'Khi nào hồ sơ được duyệt nhanh?'] : []),
      ...(q.coGui ? ['Bạn có thể soạn đề nghị được không?'] : []),
      'Bạn làm được gì?',
    ].slice(0, 3)
    return {
      answer: { text: 'Anh/chị đang muốn tôi hỗ trợ việc cụ thể nào (ví dụ soạn đề nghị, duyệt nhanh hay tra cứu số liệu)? Chọn một gợi ý hoặc nêu rõ giúp tôi.', by: 'tro-ly' },
      goiY,
    }
  }

  // Targeted capability query: exact requested items in asked order (including unauthorized/unsupported), deduplicated.
  const muc: KhaNangItemView[] = []
  const gioiHan: KhaNangGioiHan[] = []
  const danhSach: KhaNangDanhSachItem[] = []
  const ordered: Array<{ loai: 'cap' | 'unsup'; id: string }> = phanTich.thuTu ?? [
    ...(phanTich.muc ?? []).map((id) => ({ loai: 'cap' as const, id })),
    ...(phanTich.ngoai ?? []).map((id) => ({ loai: 'unsup' as const, id })),
  ]
  for (const entry of ordered) {
    if (entry.loai === 'cap') {
      const cap = BY_ID.get(entry.id)
      if (!cap) continue
      if (cap.duocDung(q)) {
        const view = itemView(cap, q, trang)
        muc.push(view)
        danhSach.push({ ...view, duocDung: true })
      } else {
        const lim: KhaNangGioiHan = { id: cap.id, ten: cap.ten, lyDo: cap.lyDoThieuQuyen }
        gioiHan.push(lim)
        danhSach.push({ ...lim, duocDung: false })
      }
    } else {
      const u = UNSUPPORTED.find((x) => x.id === entry.id)
      if (u) {
        const lim: KhaNangGioiHan = { id: u.id, ten: u.ten, lyDo: u.lyDo }
        gioiHan.push(lim)
        danhSach.push({ ...lim, duocDung: false })
      }
    }
  }

  let text: string
  if (muc.length && !gioiHan.length) {
    text = muc.length === 1
      ? `Có, tôi hỗ trợ được việc ${muc[0].ten.toLowerCase()}:`
      : 'Có, tôi hỗ trợ được các việc anh/chị vừa hỏi:'
  } else if (muc.length && gioiHan.length) {
    const isDraftOnlyVsApprove = muc.length === 1 && muc[0].id === 'soan-de-nghi' && gioiHan.length === 1 && gioiHan[0].id === 'duyet-nhanh'
    text = isDraftOnlyVsApprove ? 'Anh/chị có thể soạn đề nghị. Quyền duyệt phụ thuộc vào nhóm được giao.' : ''
  } else {
    text = 'Tài khoản hoặc phiên bản hiện tại chưa hỗ trợ yêu cầu này:'
  }

  return {
    answer: { text, by: 'tro-ly' },
    khaNang: {
      loai: 'chi-dinh',
      macDinh: muc.length,
      muc,
      gioiHan,
      danhSach,
    },
  }
}

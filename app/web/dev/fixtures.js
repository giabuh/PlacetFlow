// SPDX-License-Identifier: Apache-2.0
// Sample data for `vite --mode mock`, shaped like the BFF responses (app/server/index.js). Never part of a build.

export const USERS = {
  sv: { name: 'Nguyễn Văn An', preferred_username: '2280600001', realm_access: { roles: ['sinh-vien'] } },
  ctsv: { name: 'Trần Thị Bình', preferred_username: 'canbo.ctsv', realm_access: { roles: ['ctsv'] } },
  admin: { name: 'Lê Minh Châu', preferred_username: 'quantri', realm_access: { roles: ['ctsv', 'quan-tri-quy-trinh'] } },
}

const field = (id, name, type, extra = {}) => ({ id, name, type, value: null, readable: true, writable: true, required: true, ...extra })
const docTypes = [{ id: 'vay-von', name: 'Vay vốn ngân hàng chính sách' }, { id: 'nvqs', name: 'Hoãn nghĩa vụ quân sự' }, { id: 'xe-buyt', name: 'Đi xe buýt' }]

export const processes = [
  { id: 'xac-nhan-sinh-vien:3:1', key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận sinh viên', fields: [
    field('docType', 'Loại giấy', 'enum', { enumValues: docTypes }),
    field('title', 'Mục đích sử dụng', 'string'),
    field('note', 'Ghi chú', 'string', { required: false }),
  ] },
  { id: 'duyet-de-cuong:1:2', key: 'duyet-de-cuong', name: 'Duyệt đề cương học phần', fields: [
    field('maHocPhan', 'Mã học phần', 'string'),
    field('title', 'Tên đề cương', 'string'),
    field('attachment', 'Tệp đề cương', 'string'),
  ] },
  { id: 'duyet-to-trinh:1:3', key: 'duyet-to-trinh', name: 'Duyệt tờ trình chi', fields: [
    field('title', 'Nội dung tờ trình', 'string'),
    field('soTien', 'Số tiền (đồng)', 'long'),
    field('attachment', 'Tờ trình đã ký', 'string', { required: false }),
  ] },
]

const LONG = 'Xin giấy xác nhận đang học để bổ sung hồ sơ vay vốn tại Ngân hàng Chính sách xã hội chi nhánh huyện Củ Chi, hạn nộp hồ sơ là thứ Sáu tuần này nên em rất mong được Phòng Công tác sinh viên xem xét sớm giúp em'
const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString()
const verdicts = ['hop-le', 'can-luu-y', 'khong-du-dieu-kien', 'khong-kha-dung']

export function requests() {
  const rows = [
    { title: LONG, status: 'Phòng CTSV duyệt', done: false, aiVerdict: 'hop-le', aiReview: 'Đủ điều kiện theo hồ sơ; ghi chú không có điểm bất thường.', guidance: { summary: 'Hồ sơ đang chờ Phòng CTSV duyệt.', nextAction: 'wait', label: 'Đang xử lý' } },
    { title: 'Giấy xác nhận để hoãn nghĩa vụ quân sự', status: 'Bổ sung hồ sơ', done: false, taskId: 'task-supp', comment: 'Bạn ghi rõ phường cư trú hiện tại.', aiVerdict: 'can-luu-y', aiReview: 'Ghi chú cần lưu ý: xin gửi giấy cho người nhận ngoài trường.', guidance: { summary: 'Hồ sơ đang chờ bạn: Bổ sung hồ sơ.', nextAction: 'supplement', label: 'Bổ sung hồ sơ' } },
    { title: 'Giấy xác nhận đi xe buýt', status: 'Đã duyệt', done: true, comment: 'Hướng dẫn nhận giấy: https://ctsv.truongmau.example.vn/huongdan/nhangiayxacnhansinhvientructuyenkhongcandentruong?ma=2280600001', aiVerdict: 'hop-le', guidance: { summary: 'Văn bản đã được cấp. Bạn có thể xem và tải tại mục Văn bản.', nextAction: 'documents', label: 'Xem văn bản' } },
    { title: 'Giấy xác nhận vay vốn học kỳ 1', status: 'Từ chối', done: true, aiVerdict: 'khong-du-dieu-kien', aiReview: 'Không đủ điều kiện: đã dùng hết hạn mức giấy vay vốn trong học kỳ.', comment: 'Đã cấp 1 giấy trong học kỳ này.', guidance: { summary: 'Hồ sơ đã bị từ chối. Hãy đọc ý kiến người duyệt; liên hệ đơn vị xử lý nếu cần làm rõ.', nextAction: 'contact', label: 'Xem ý kiến người duyệt' } },
    { title: 'Tờ trình mua máy chiếu phòng B2.04', status: 'Ban Giám đốc duyệt', done: false, escalation: 'Số tiền vượt định mức còn lại của đơn vị.', guidance: { summary: 'Hồ sơ đang chờ Ban Giám đốc duyệt.', nextAction: 'wait', label: 'Đang xử lý' } },
  ]
  for (let i = 0; i < 7; i++) rows.push({ title: `Giấy xác nhận sinh viên số ${i + 1}`, status: i % 2 ? 'Đã duyệt' : 'Từ chối', done: true, aiVerdict: verdicts[i % 4], guidance: { summary: 'Quy trình đã kết thúc.', nextAction: 'contact', label: 'Xem ý kiến người duyệt' } })
  return rows.map((r, i) => ({ id: i + 1, process_instance_id: `pi-${i + 1}`, created_at: ago(i * 20 + 2), process: i === 4 ? 'Duyệt tờ trình chi' : 'Giấy xác nhận sinh viên', taskId: null, escalation: null, comment: null, revisions: [], ...r }))
}

export function tasks() {
  const names = ['Nguyễn Văn An', 'Phạm Thu Hà', 'Đỗ Quang Huy', 'Võ Thị Lan', 'Bùi Minh Khoa', 'Hồ Ngọc Mai', 'Đặng Tuấn']
  return names.map((who, i) => ({
    id: `task-${i + 1}`, name: 'Phòng CTSV duyệt', taskDefinitionKey: 'ctsvReview', createTime: ago(i * 5 + 1),
    title: i === 0 ? LONG : `Giấy xác nhận ${docTypes[i % 3].name.toLowerCase()}`, initiator: `22806000${10 + i} · ${who}`,
    aiVerdict: i < 3 ? 'hop-le' : verdicts[(i % 3) + 1], escalation: i === 5 ? 'Định mức còn lại vừa bị dùng hết.' : null,
  }))
}

export const handled = () => [
  { processInstanceId: 'pi-h1', process: 'Duyệt tờ trình chi', title: 'Tờ trình mua máy chiếu phòng B2.04', waitingFor: 'Ban Giám đốc duyệt', escalation: 'Số tiền vượt định mức còn lại của đơn vị.', issueError: null },
  { processInstanceId: 'pi-h2', process: 'Giấy xác nhận sinh viên', title: 'Giấy xác nhận vay vốn', waitingFor: 'Kiểm tra lại trước khi cấp', escalation: null, issueError: 'Chưa cấp được văn bản: hồ sơ sinh viên vừa thay đổi.' },
]

export function taskDetail(id) {
  const supplement = id === 'task-supp'
  const form = supplement
    ? [field('note', 'Ghi chú', 'string', { value: 'Em ở phường 7', required: false })]
    : [field('decision', 'Quyết định', 'enum', { enumValues: [{ id: 'duyet', name: 'Duyệt' }, { id: 'tu-choi', name: 'Từ chối' }, { id: 'bo-sung', name: 'Yêu cầu bổ sung' }] }),
      field('comment', 'Ý kiến', 'string', { required: false })]
  return {
    id, taskDefinitionKey: supplement ? 'supplement' : 'ctsvReview', name: supplement ? 'Bổ sung hồ sơ' : 'Phòng CTSV duyệt',
    process: 'Giấy xác nhận sinh viên', initiator: '2280600001', form,
    details: [{ id: 'docType', name: 'Loại giấy', value: 'Vay vốn ngân hàng chính sách' }, { id: 'title', name: 'Mục đích sử dụng', value: LONG }, { id: 'attachment', name: 'Tệp đính kèm', value: 'f1/bang-diem-hk1.pdf' }],
    ai: { verdict: 'can-luu-y', review: 'Ghi chú cần lưu ý: xin gửi giấy cho người nhận ngoài trường.' },
    ruleReasons: null, issueError: null, escalation: null, lastComment: supplement ? 'Bạn ghi rõ phường cư trú hiện tại.' : null,
    changes: supplement ? [] : [{ id: 'note', name: 'Ghi chú', before: '', after: 'Em ở phường 7, quận Gò Vấp' }],
    revisions: supplement ? [] : [{ at: ago(30), question: 'Bạn ghi rõ phường cư trú hiện tại.', changes: [{ id: 'note', name: 'Ghi chú', before: '', after: 'Em ở phường 7, quận Gò Vấp' }] }],
  }
}

export function documents(username) {
  const day = 864e5
  const rows = [
    { status: 'hop-le', process_key: 'xac-nhan-sinh-vien', doc_type_label: 'Giấy xác nhận sinh viên · Vay vốn', holder_id: '2280600001', full_name: 'Nguyễn Văn An', issuer_group: 'ctsv' },
    { status: 'hop-le', process_key: 'xac-nhan-sinh-vien', doc_type_label: 'Giấy xác nhận sinh viên · Đi xe buýt', holder_id: '2280600012', full_name: 'Phạm Thu Hà', issuer_group: 'ctsv', student_changed: true },
    { status: 'het-han', process_key: 'xac-nhan-sinh-vien', doc_type_label: 'Giấy xác nhận sinh viên · Hoãn nghĩa vụ quân sự', holder_id: '2280600001', full_name: 'Nguyễn Văn An', issuer_group: 'ctsv' },
    { status: 'da-thu-hoi', process_key: 'xac-nhan-sinh-vien', doc_type_label: 'Giấy xác nhận sinh viên · Vay vốn', holder_id: '2280600013', full_name: 'Đỗ Quang Huy', issuer_group: 'ctsv' },
    { status: 'hop-le', process_key: 'duyet-de-cuong', doc_type_label: 'Quyết định ban hành đề cương học phần', holder_id: 'gv.lan', full_name: 'Võ Thị Lan', issuer_group: 'phong-dao-tao' },
  ]
  return rows.map((r, i) => ({ id: `0000000${i}-0000-4000-8000-000000000000`, issued_at: new Date(Date.now() - (i * 9 + 1) * day).toISOString(), expires_at: new Date(Date.now() + (r.status === 'het-han' ? -2 : 28) * day).toISOString(), student_changed: false, ...r }))
    .filter((r) => username === 'canbo.ctsv' || username === 'quantri' ? true : r.holder_id === username)
}

export const insightProcesses = () => [{ key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận sinh viên' }, { key: 'duyet-de-cuong', name: 'Duyệt đề cương học phần' }]

export const insights = (key) => ({
  scope: `100 hồ sơ gần nhất của quy trình ${key}`, total: 100, needsSupplement: 18, rejected: 7, aiAvailable: true,
  groups: [
    { title: 'Thiếu thông tin nơi cư trú', count: 9, suggestion: 'Thêm ô "Phường/xã cư trú" bắt buộc vào biểu mẫu giấy hoãn nghĩa vụ quân sự.', examples: [{ id: 'pi-1', excerpt: 'Bạn ghi rõ phường cư trú hiện tại.', taskId: 'task-1' }, { id: 'pi-2', excerpt: 'Thiếu địa chỉ thường trú.', taskId: null }] },
    { title: 'Xin gửi giấy cho bên thứ ba', count: 5, suggestion: 'Ghi rõ trong hướng dẫn: giấy chỉ giao cho chính sinh viên.', examples: [{ id: 'pi-3', excerpt: 'Nhờ trường gửi thẳng cho công ty.', taskId: null }] },
    { title: 'Vượt hạn mức trong học kỳ', count: 4, suggestion: 'Hiện số giấy còn được cấp ngay trên biểu mẫu.', examples: [{ id: 'pi-4', excerpt: 'Đã cấp 1 giấy trong học kỳ này.', taskId: null }] },
  ],
})

export const adminProcesses = () => [
  { key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận sinh viên', version: 3, deployedAt: ago(48), running: 12 },
  { key: 'duyet-de-cuong', name: 'Duyệt đề cương học phần', version: 1, deployedAt: ago(30), running: 4 },
  { key: 'duyet-to-trinh', name: 'Duyệt tờ trình chi', version: 1, deployedAt: ago(30), running: 2 },
]

export const preflight = (values) => {
  const missing = processes[0].fields.filter((f) => f.required && !String(values[f.id] ?? '').trim()).map((f) => ({ id: f.id, name: f.name }))
  return { missing, verdict: missing.length ? 'khong-kha-dung' : 'hop-le', review: missing.length ? 'Chưa đủ thông tin để kiểm tra điều kiện.' : 'Đủ điều kiện theo hồ sơ; ghi chú không có điểm bất thường.', nextSteps: missing.length ? [] : ['Gửi đề nghị để Phòng CTSV duyệt.'] }
}

export const verify = (status) => status === 'khong-ton-tai' ? { status } : {
  status, doc_type_label: 'Giấy xác nhận sinh viên · Vay vốn', name_short: 'Nguyễn V. A.', student_tail: '0001', school_name: 'Trường Đại học Mẫu',
  issued_at: ago(240), expires_at: ago(status === 'het-han' ? 24 : -480), revoked_at: status === 'da-thu-hoi' ? ago(5) : null, pdf_sha256: 'a'.repeat(64),
}

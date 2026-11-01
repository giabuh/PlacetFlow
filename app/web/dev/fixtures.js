// SPDX-License-Identifier: Apache-2.0
// Sample data for `vite --mode mock`, shaped like the BFF responses (app/server/index.js). Never part of a build.

export const USERS = {
  sv: { name: 'Nguyễn Văn An', preferred_username: '2280600001', realm_access: { roles: ['sinh-vien'] } },
  ctsv: { name: 'Trần Thị Bình', preferred_username: 'canbo.ctsv', realm_access: { roles: ['ctsv'] } },
  admin: { name: 'Lê Minh Châu', preferred_username: 'qt.quytrinh', realm_access: { roles: ['ctsv', 'quan-tri-quy-trinh'] } },
  qtdt: { name: 'Quản trị Đào tạo', preferred_username: 'qt.daotao', realm_access: { roles: ['quan-tri-quy-trinh', 'phong-dao-tao'] } },
  lead: { name: 'Nguyễn Hiệu Trưởng', preferred_username: 'bgd.hieutruong', realm_access: { roles: ['ban-giam-doc'] } },
  tp: { name: 'Phạm Trưởng Phòng', preferred_username: 'tp.hcth', realm_access: { roles: ['nhan-vien', 'tp-hcth'] } },
}

// api.vai_tro: the label of each Keycloak realm role (`ten` copies the realm description) and its office.
export const roles = () => [
  ['sinh-vien', 'Sinh viên', ''],
  ['ctsv', 'Cán bộ Công tác sinh viên', 'Phòng Công tác sinh viên'],
  ['giang-vien', 'Giảng viên', ''],
  ['phong-dao-tao', 'Chuyên viên Phòng Đào tạo', 'Phòng Đào tạo'],
  ['nhan-vien', 'Nhân viên gửi tờ trình', ''],
  ['ban-giam-doc', 'Ban Giám đốc', 'Ban Giám đốc'],
  ['quan-tri-quy-trinh', 'Quản trị quy trình (tải BPMN/DMN)', ''],
  ['tbm-cntt', 'Trưởng bộ môn Công nghệ phần mềm', 'Bộ môn Công nghệ phần mềm'],
  ['tbm-qtkd', 'Trưởng bộ môn Quản trị kinh doanh', 'Bộ môn Quản trị kinh doanh'],
  ['tp-hcth', 'Trưởng phòng Hành chính - Tổng hợp', 'Phòng Hành chính - Tổng hợp'],
  ['tp-qtvt', 'Trưởng phòng Quản trị - Vật tư', 'Phòng Quản trị - Vật tư'],
].map(([ma, ten, phong_ban]) => ({ ma, ten, phong_ban }))

const field = (id, name, type, extra = {}) => ({ id, name, type, value: null, readable: true, writable: true, required: true, ...extra })
const docTypes = [{ id: 'vay-von', name: 'Vay vốn ngân hàng chính sách' }, { id: 'nvqs', name: 'Hoãn nghĩa vụ quân sự' }, { id: 'xe-buyt', name: 'Đi xe buýt' }]

// description, department, starters, steps and document are what /api/processes derives from the BPMN (server/definition.js,
// server/progress.js planSteps from the start). The fourth process declares no department: it lands in the "Khác" group.
const planned = (...rows) => rows.map(([id, name, state]) => ({ id, name, state }))

export const processes = [
  { id: 'xac-nhan-sinh-vien:3:1', key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận sinh viên', fields: [
    field('docType', 'Loại giấy', 'enum', { enumValues: docTypes }),
    field('title', 'Mục đích sử dụng', 'string'),
    field('note', 'Ghi chú', 'string', { required: false }),
  ],
  description: 'Sinh viên xin giấy xác nhận đang học để vay vốn, hoãn nghĩa vụ quân sự hoặc đi xe buýt. Hồ sơ được đối chiếu với dữ liệu Phòng Đào tạo và Phòng CTSV; giấy có mã QR để bên nhận kiểm tra.',
  department: 'Phòng Công tác sinh viên', starters: ['sinh-vien'],
  steps: planned(['ctsvReview', 'Phòng CTSV duyệt', 'next'], ['issue', 'Cấp giấy', 'next']), document: 'Giấy xác nhận sinh viên' },
  { id: 'duyet-de-cuong:1:2', key: 'duyet-de-cuong', name: 'Duyệt đề cương học phần', fields: [
    field('maHocPhan', 'Mã học phần', 'string'),
    field('title', 'Tên đề cương', 'string'),
    field('attachment', 'Tệp đề cương', 'string'),
  ],
  description: 'Giảng viên gửi đề cương học phần. Trưởng bộ môn phụ trách học phần duyệt chuyên môn, Phòng Đào tạo ban hành; phiếu ban hành có mã QR, đối chiếu được với tệp đề cương gốc.',
  department: 'Phòng Đào tạo', starters: ['giang-vien'],
  steps: planned(['tbmReview', 'Trưởng bộ môn duyệt', 'maybe'], ['pdtReview', 'Phòng Đào tạo duyệt', 'next'], ['issue', 'Ban hành đề cương', 'next']),
  document: 'Phiếu ban hành đề cương học phần' },
  { id: 'duyet-to-trinh:1:3', key: 'duyet-to-trinh', name: 'Duyệt tờ trình chi', fields: [
    field('title', 'Nội dung tờ trình', 'string'),
    field('soTien', 'Số tiền (đồng)', 'long'),
    field('attachment', 'Tờ trình đã ký', 'string', { required: false }),
  ],
  description: 'Nhân viên gửi tờ trình chi. Cấp duyệt được chọn theo ngưỡng và định mức còn lại của đơn vị; phiếu phê duyệt có mã QR.',
  department: 'Phòng Kế hoạch - Tài chính', starters: ['nhan-vien'],
  steps: planned(['tpReview', 'Trưởng phòng duyệt', 'maybe'], ['bgdReview', 'Ban Giám đốc duyệt', 'maybe'], ['issue', 'Cấp phiếu phê duyệt', 'next']),
  document: 'Phiếu phê duyệt tờ trình' },
  { id: 'de-nghi-khac:1:4', key: 'de-nghi-khac', name: 'Đề nghị khác', fields: [
    field('title', 'Nội dung đề nghị', 'string'),
    field('note', 'Ghi chú', 'string', { required: false }),
  ],
  description: 'Đề nghị chung gửi Phòng Hành chính - Tổng hợp xem xét khi chưa có quy trình riêng; không cấp văn bản.',
  department: '', starters: ['sinh-vien', 'giang-vien', 'nhan-vien'],
  steps: planned(['hcthReview', 'Phòng Hành chính - Tổng hợp duyệt', 'next']), document: null },
]

const LONG = 'Xin giấy xác nhận đang học để bổ sung hồ sơ vay vốn tại Ngân hàng Chính sách xã hội chi nhánh huyện Củ Chi, hạn nộp hồ sơ là thứ Sáu tuần này nên em rất mong được Phòng Công tác sinh viên xem xét sớm giúp em'
const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString()
const verdicts = ['hop-le', 'can-luu-y', 'khong-du-dieu-kien', 'khong-kha-dung']

export function requests() {
  const rows = [
    { title: LONG, status: 'Phòng CTSV duyệt', done: false, created_at: ago(50), revisions: [{ at: ago(30), question: 'Bạn đính kèm bảng điểm học kỳ gần nhất.', changes: [{ id: 'attachment', name: 'Tệp đính kèm', before: '', after: 'f1/bang-diem-hk1.pdf' }] }], aiVerdict: 'hop-le', aiReview: 'Đủ điều kiện theo hồ sơ; ghi chú không có điểm bất thường.', guidance: { summary: 'Hồ sơ đang chờ Phòng CTSV duyệt.', nextAction: 'wait', label: 'Đang xử lý' } },
    { title: 'Giấy xác nhận để hoãn nghĩa vụ quân sự', status: 'Bổ sung hồ sơ', done: false, taskId: 'task-supp', comment: 'Bạn ghi rõ phường cư trú hiện tại.', aiVerdict: 'can-luu-y', aiReview: 'Ghi chú cần lưu ý: xin gửi giấy cho người nhận ngoài trường.', guidance: { summary: 'Hồ sơ đang chờ bạn: Bổ sung hồ sơ.', nextAction: 'supplement', label: 'Bổ sung hồ sơ' } },
    { title: 'Giấy xác nhận đi xe buýt', status: 'Đã duyệt', done: true, comment: 'Hướng dẫn nhận giấy: https://ctsv.truongmau.example.vn/huongdan/nhangiayxacnhansinhvientructuyenkhongcandentruong?ma=2280600001', aiVerdict: 'hop-le', guidance: { summary: 'Văn bản đã được cấp. Bạn có thể xem và tải tại mục Văn bản.', nextAction: 'documents', label: 'Xem văn bản' } },
    { title: 'Giấy xác nhận vay vốn học kỳ 1', status: 'Từ chối', done: true, aiVerdict: 'khong-du-dieu-kien', aiReview: 'Không đủ điều kiện: đã dùng hết hạn mức giấy vay vốn trong học kỳ.', comment: 'Đã cấp 1 giấy trong học kỳ này.', guidance: { summary: 'Hồ sơ đã bị từ chối. Hãy đọc ý kiến người duyệt; liên hệ đơn vị xử lý nếu cần làm rõ.', nextAction: 'contact', label: 'Xem ý kiến người duyệt' } },
    { title: 'Tờ trình mua máy chiếu phòng B2.04', status: 'Trưởng phòng duyệt', done: false, guidance: { summary: 'Hồ sơ đang chờ Trưởng phòng duyệt.', nextAction: 'wait', label: 'Đang xử lý' } },
  ]
  for (let i = 0; i < 7; i++) rows.push({ title: `Giấy xác nhận sinh viên số ${i + 1}`, status: i % 2 ? 'Đã duyệt' : 'Từ chối', done: true, aiVerdict: verdicts[i % 4], guidance: { summary: 'Quy trình đã kết thúc.', nextAction: 'contact', label: 'Xem ý kiến người duyệt' } })
  return rows.map((r, i) => ({ id: i + 1, process_instance_id: `pi-${i + 1}`, created_at: ago(i * 20 + 2), process: i === 4 ? 'Duyệt tờ trình chi' : 'Giấy xác nhận sinh viên', taskId: null, escalation: null, comment: null, revisions: [], ...r }))
}

// /api/requests/:pid/timeline of the student's requests. steps are what server/progress.js planSteps gives for each
// state (the supplement step is the current step while the student holds it), progress is progressOf(steps) and the
// events are the milestones the BFF lists, oldest first.
const STEP = {
  ctsvReview: 'Phòng CTSV duyệt', supplement: 'Bổ sung thông tin', issueXn: 'Cấp giấy',
  tpReview: 'Trưởng phòng duyệt', bgdReview: 'Ban Giám đốc duyệt', issueTt: 'Cấp phiếu phê duyệt',
}
const CTSV = { by: 'canbo.ctsv', byName: USERS.ctsv.name }
const VERB = { duyet: 'đã duyệt', 'tu-choi': 'đã từ chối', 'bo-sung': 'yêu cầu bổ sung' }
const ISSUED_DOC = '00000000-0000-4000-8000-000000000000'

// Ruling R6: the requester's supplement step is not counted; a step is finished when it is done and not current or
// next again; of counts the distinct ids still in play (a done issue never is); null when nothing is current.
function progressOf(steps) {
  if (!steps.some((st) => st.state === 'current')) return null
  const counted = steps.filter((st) => st.id !== 'supplement' && !(st.id === 'issue' && st.state === 'done'))
  const ahead = new Set(counted.filter((st) => st.state === 'current' || st.state === 'next').map((st) => st.id))
  const finished = new Set(counted.filter((st) => st.state === 'done' && !ahead.has(st.id)).map((st) => st.id))
  const of = new Set(counted.filter((st) => ['done', 'current', 'next'].includes(st.state)).map((st) => st.id)).size
  return { at: Math.min(finished.size + 1, of), of }
}

// pi-1 waits at CTSV after one supplement round, pi-2 is back with the student, pi-3 was issued, pi-4 rejected,
// pi-5 is a tờ trình at Trưởng phòng whose Ban Giám đốc step depends on the amount. pi-6… ended like pi-3 or pi-4.
function plan(r, i) {
  const ask = (h, comment) => ({ id: 'ctsvReview', name: STEP.ctsvReview, state: 'done', ...CTSV, at: ago(h), decision: 'bo-sung', comment })
  const decide = (h, decision, comment = '') => ({ id: 'ctsvReview', name: STEP.ctsvReview, state: 'done', ...CTSV, at: ago(h), decision, comment })
  const issued = { id: 'issue', name: STEP.issueXn, state: 'done' }
  if (i === 0) return { trail: [ask(40, 'Bạn đính kèm bảng điểm học kỳ gần nhất.')], ahead: [['ctsvReview', STEP.ctsvReview, 'current'], ['issue', STEP.issueXn, 'next']] }
  if (i === 1) return { trail: [ask(10, r.comment)], ahead: [['supplement', STEP.supplement, 'current'], ['ctsvReview', STEP.ctsvReview, 'next'], ['issue', STEP.issueXn, 'next']] }
  if (i === 4) return { trail: [], ahead: [['tpReview', STEP.tpReview, 'current'], ['bgdReview', STEP.bgdReview, 'maybe'], ['issue', STEP.issueTt, 'next']] }
  const hours = Date.now() - Date.parse(r.created_at)
  const at = hours / 3600e3 - 4
  const approved = r.status === 'Đã duyệt'
  return { trail: [decide(at, approved ? 'duyet' : 'tu-choi', r.comment ?? '')], ended: ago(at - 0.1), approved, after: approved ? [issued] : [] }
}

export function timeline(pid) {
  const all = requests()
  const i = all.findIndex((r) => r.process_instance_id === pid)
  if (i < 0) return null
  const r = all[i]
  const p = plan(r, i)
  const steps = [...p.trail, ...(p.after ?? []), ...(p.ahead ?? []).map(([id, name, state]) => ({ id, name, state }))]
  const documentId = p.approved ? ISSUED_DOC : null
  const events = [
    { at: r.created_at, text: 'Gửi đề nghị' },
    ...r.revisions.map((rev) => ({ at: rev.at, text: 'Bổ sung hồ sơ' })),
    ...p.trail.map((t) => ({ at: t.at, text: `${t.name}: ${t.byName ?? t.by} ${VERB[t.decision]}` })),
    ...(documentId ? [{ at: p.ended, text: 'Đã cấp văn bản' }] : []),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  return {
    processInstanceId: pid, process: r.process, title: r.title, status: r.status, done: r.done, taskId: r.taskId ?? null,
    documentId, steps, progress: progressOf(steps), events,
  }
}

// Open work per mock user. ctsv (and admin, who also holds ctsv) review Giấy xác nhận; tp gets tờ trình through the dynamic group
// tp-hcth; qtdt is the Phòng Đào tạo step of đề cương; lead is the Ban Giám đốc step of tờ trình. A student only gets the
// supplement step of their own request. Ids keep a prefix per step: taskDetail() reads the step from it.
const TASK_AGES = [1, 6, 11, 20, 30, 80, 100]
const reviewTask = (id, name, key, hoursAgo, rest) => ({ id, name, taskDefinitionKey: key, createTime: ago(hoursAgo), escalation: null, ...rest })

export function tasks(who = 'ctsv') {
  if (who === 'sv') {
    return [{ id: 'task-supp', name: 'Bổ sung hồ sơ', taskDefinitionKey: 'supplement', createTime: new Date().toISOString(),
      title: 'Giấy xác nhận để hoãn nghĩa vụ quân sự', initiator: USERS.sv.preferred_username, aiVerdict: 'can-luu-y', escalation: null,
      processKey: 'xac-nhan-sinh-vien', process: 'Giấy xác nhận sinh viên' }]
  }
  if (who === 'tp') {
    const base = { processKey: 'duyet-to-trinh', process: 'Duyệt tờ trình chi' }
    return [
      reviewTask('task-tp1', 'Trưởng phòng duyệt', 'tpReview', 3, { ...base, title: 'Tờ trình mua máy chiếu phòng B2.04', initiator: 'nv.hcth · Đỗ Minh Hải', aiVerdict: 'hop-le' }),
      reviewTask('task-tp2', 'Trưởng phòng duyệt', 'tpReview', 26, { ...base, title: 'Tờ trình sửa điều hòa phòng họp tầng 3', initiator: 'nv.hcth · Đỗ Minh Hải', aiVerdict: 'can-luu-y' }),
      reviewTask('task-tp3', 'Trưởng phòng duyệt', 'tpReview', 50, { ...base, title: 'Tờ trình mua văn phòng phẩm quý 4', initiator: 'nv.hcth · Đỗ Minh Hải', aiVerdict: 'hop-le' }),
    ]
  }
  if (who === 'qtdt') {
    const base = { name: 'Phòng Đào tạo duyệt', taskDefinitionKey: 'pdtReview', processKey: 'duyet-de-cuong', process: 'Duyệt đề cương học phần' }
    return [
      reviewTask('task-pdt1', base.name, base.taskDefinitionKey, 8, { ...base, title: 'Đề cương học phần Phát triển ứng dụng web (INT3306)', initiator: 'gv.an · Nguyễn Văn An', aiVerdict: 'hop-le' }),
      reviewTask('task-pdt2', base.name, base.taskDefinitionKey, 40, { ...base, title: 'Đề cương học phần Quản trị dự án phần mềm (INT3117)', initiator: 'gv.binh · Lê Thị Bình', aiVerdict: 'can-luu-y' }),
    ]
  }
  if (who === 'lead') {
    const base = { processKey: 'duyet-to-trinh', process: 'Duyệt tờ trình chi' }
    return [
      reviewTask('task-bgd1', 'Ban Giám đốc duyệt', 'bgdReview', 5, { ...base, title: 'Tờ trình xây dựng phòng thực hành mạng', initiator: 'nv.hcth · Đỗ Minh Hải', aiVerdict: 'hop-le', escalation: 'Số tiền vượt ngưỡng Trưởng phòng duyệt.' }),
      reviewTask('task-bgd2', 'Ban Giám đốc duyệt', 'bgdReview', 29, { ...base, title: 'Tờ trình thuê đơn vị bảo trì thang máy', initiator: 'nv.qtvt · Vũ Thu Trang', aiVerdict: 'can-luu-y', escalation: 'Số tiền vượt định mức còn lại của đơn vị.' }),
    ]
  }
  const names = ['Nguyễn Văn An', 'Phạm Thu Hà', 'Đỗ Quang Huy', 'Võ Thị Lan', 'Bùi Minh Khoa', 'Hồ Ngọc Mai', 'Đặng Tuấn']
  return names.map((person, i) => reviewTask(`task-${i + 1}`, 'Phòng CTSV duyệt', 'ctsvReview', TASK_AGES[i], {
    title: i === 0 ? LONG : `Giấy xác nhận ${docTypes[i % 3].name.toLowerCase()}`, initiator: `22806000${10 + i} · ${person}`,
    aiVerdict: i < 3 ? 'hop-le' : verdicts[(i % 3) + 1], escalation: i === 5 ? 'Định mức còn lại vừa bị dùng hết.' : null,
    processKey: 'xac-nhan-sinh-vien', process: 'Giấy xác nhận sinh viên',
  }))
}

export const handled = () => [
  { processInstanceId: 'pi-h1', process: 'Duyệt tờ trình chi', title: 'Tờ trình mua máy chiếu phòng B2.04', waitingFor: 'Ban Giám đốc duyệt', escalation: 'Số tiền vượt định mức còn lại của đơn vị.', issueError: null },
  { processInstanceId: 'pi-h2', process: 'Giấy xác nhận sinh viên', title: 'Giấy xác nhận vay vốn', waitingFor: 'Kiểm tra lại trước khi cấp', escalation: null, issueError: 'Chưa cấp được văn bản: hồ sơ sinh viên vừa thay đổi.' },
]

const money = (n) => new Intl.NumberFormat('vi-VN').format(n)
const card = (name, source, department, found, pairs = []) => ({ name, source, department, found, fields: found ? pairs.map(([label, value]) => ({ label, value })) : [] })
const decisionForm = () => [
  field('decision', 'Quyết định', 'enum', { enumValues: [{ id: 'duyet', name: 'Duyệt' }, { id: 'tu-choi', name: 'Từ chối' }, { id: 'bo-sung', name: 'Yêu cầu bổ sung' }] }),
  field('comment', 'Ý kiến', 'string', { required: false }),
]
const AI_REVIEW = {
  'hop-le': 'Đủ điều kiện theo hồ sơ; không có điểm bất thường.',
  'can-luu-y': 'Ghi chú cần lưu ý: xin gửi giấy cho người nhận ngoài trường.',
  'khong-du-dieu-kien': 'Không đủ điều kiện theo dữ liệu liên thông.',
  'khong-kha-dung': 'Chưa đủ thông tin để kiểm tra điều kiện.',
}

// What each review step shows next to the decision: the department data the process looked up and the rule result,
// as /api/tasks/:id builds them (server/linked.js). Supplement steps get linked: [] and rule: null.
const REVIEW = {
  ctsvReview: (row) => {
    const [mssv, name] = row.initiator.split(' · ')
    return {
      process: 'Giấy xác nhận sinh viên', initiator: mssv,
      details: [{ id: 'docType', name: 'Loại giấy', value: 'Vay vốn ngân hàng chính sách' }, { id: 'title', name: 'Mục đích sử dụng', value: row.title }, { id: 'attachment', name: 'Tệp đính kèm', value: 'f1/bang-diem-hk1.pdf' }],
      linked: [
        card('sv', 'Hồ sơ sinh viên', 'Phòng Đào tạo', true, [['Mã số sinh viên', mssv], ['Họ tên', name], ['Lớp', 'DH22CNTT1'], ['Khoa', 'Công nghệ thông tin'], ['Tình trạng học tập', 'Đang học'], ['Đang bị kỷ luật', 'Không']]),
        card('hm', 'Giấy xác nhận còn hiệu lực trong học kỳ', 'Sổ văn bản', true, [['Mã số sinh viên', mssv], ['Số giấy vay vốn', '1'], ['Số giấy hoãn NVQS', '0']]),
      ],
      rule: { ok: false, reasons: ['Đã dùng hết 1 giấy vay vốn trong học kỳ'] },
    }
  },
  tpReview: (row) => {
    const ok = row.id !== 'task-tp2'
    return {
      process: 'Duyệt tờ trình chi', initiator: 'nv.hcth',
      details: [{ id: 'title', name: 'Nội dung tờ trình', value: row.title }, { id: 'soTien', name: 'Số tiền (đồng)', value: money(ok ? 12500000 : 36000000) }, { id: 'attachment', name: 'Tờ trình đã ký', value: 'f2/to-trinh-da-ky.pdf' }],
      linked: [
        card('cb', 'Hồ sơ cán bộ', 'Phòng Tổ chức - Nhân sự', true, [['Mã cán bộ', 'nv.hcth'], ['Họ tên', 'Đỗ Minh Hải'], ['Đơn vị', 'hcth'], ['Bộ môn', '—'], ['Chức vụ', 'Chuyên viên'], ['Nhóm duyệt của đơn vị', 'tp-hcth']]),
        card('dm', 'Định mức ngân sách còn lại', 'Phòng Kế hoạch - Tài chính', true, [['Đơn vị', 'hcth'], ['Hạn mức năm', money(50000000)], ['Ngưỡng Trưởng phòng duyệt', money(20000000)], ['Đã duyệt', money(18500000)], ['Còn lại', money(31500000)]]),
      ],
      rule: ok ? { ok: true, reasons: [] } : { ok: false, reasons: ['Số tiền vượt định mức còn lại của đơn vị'] },
    }
  },
  bgdReview: (row) => ({
    process: 'Duyệt tờ trình chi', initiator: row.initiator.split(' · ')[0],
    details: [{ id: 'title', name: 'Nội dung tờ trình', value: row.title }, { id: 'soTien', name: 'Số tiền (đồng)', value: money(84000000) }, { id: 'attachment', name: 'Tờ trình đã ký', value: 'f3/to-trinh-da-ky.pdf' }],
    linked: [
      card('dm', 'Định mức ngân sách còn lại', 'Phòng Kế hoạch - Tài chính', true, [['Đơn vị', 'qtvt'], ['Hạn mức năm', money(30000000)], ['Ngưỡng Trưởng phòng duyệt', money(10000000)], ['Đã duyệt', money(29200000)], ['Còn lại', money(800000)]]),
    ],
    rule: { ok: false, reasons: ['Số tiền vượt định mức còn lại của đơn vị'] },
  }),
  pdtReview: (row) => {
    const missing = row.id === 'task-pdt2'
    return {
      process: 'Duyệt đề cương học phần', initiator: row.initiator.split(' · ')[0],
      details: [{ id: 'maHocPhan', name: 'Mã học phần', value: missing ? 'INT3117' : 'INT3306' }, { id: 'title', name: 'Tên đề cương', value: row.title }, { id: 'attachment', name: 'Tệp đề cương', value: 'f4/de-cuong.pdf' }],
      linked: [
        card('hp', 'Danh mục học phần', 'Phòng Đào tạo', !missing, [['Mã học phần', 'INT3306'], ['Tên học phần', 'Phát triển ứng dụng web'], ['Số tín chỉ', '3'], ['Bộ môn phụ trách', 'cntt'], ['Số chuẩn đầu ra', '5'], ['Nhóm duyệt của bộ môn', 'tbm-cntt']]),
        card('cb', 'Hồ sơ cán bộ', 'Phòng Tổ chức - Nhân sự', true, [['Mã cán bộ', row.initiator.split(' · ')[0]], ['Họ tên', row.initiator.split(' · ')[1]], ['Đơn vị', 'khoa-cntt'], ['Bộ môn', 'cntt'], ['Chức vụ', 'Giảng viên'], ['Nhóm duyệt của đơn vị', 'ban-giam-doc']]),
      ],
      rule: missing ? { ok: false, reasons: ['Mã học phần không có trong danh mục'] } : { ok: true, reasons: [] },
    }
  },
}

export function taskDetail(id) {
  const base = id.replace(/-m\d+$/, '')
  const row = ['sv', 'tp', 'qtdt', 'lead', 'ctsv'].flatMap(tasks).find((t) => t.id === base) ?? tasks('ctsv')[0]
  if (row.taskDefinitionKey === 'supplement') {
    return {
      id, taskDefinitionKey: 'supplement', name: 'Bổ sung hồ sơ', process: 'Giấy xác nhận sinh viên', initiator: USERS.sv.preferred_username,
      form: [field('note', 'Ghi chú', 'string', { value: 'Em ở phường 7', required: false })],
      details: [{ id: 'docType', name: 'Loại giấy', value: 'Vay vốn ngân hàng chính sách' }, { id: 'title', name: 'Mục đích sử dụng', value: LONG }, { id: 'attachment', name: 'Tệp đính kèm', value: 'f1/bang-diem-hk1.pdf' }],
      ai: { verdict: 'can-luu-y', review: AI_REVIEW['can-luu-y'] },
      ruleReasons: null, issueError: null, escalation: null, lastComment: 'Bạn ghi rõ phường cư trú hiện tại.',
      changes: [], revisions: [], linked: [], rule: null,
    }
  }
  const review = REVIEW[row.taskDefinitionKey](row)
  const changes = [{ id: 'note', name: 'Ghi chú', before: '', after: 'Em ở phường 7, quận Gò Vấp' }]
  const xn = row.taskDefinitionKey === 'ctsvReview'
  return {
    id, taskDefinitionKey: row.taskDefinitionKey, name: row.name, form: decisionForm(),
    ai: { verdict: row.aiVerdict, review: AI_REVIEW[row.aiVerdict] },
    ruleReasons: review.rule.reasons.join('; ') || null, issueError: null, escalation: row.escalation, lastComment: null,
    changes: xn ? changes : [], revisions: xn ? [{ at: ago(30), question: 'Bạn ghi rõ phường cư trú hiện tại.', changes }] : [],
    ...review,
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
    .filter((r) => username === 'canbo.ctsv' || username === 'qt.quytrinh' ? true : r.holder_id === username)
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

// managers is the BPMN's quanLyNhom. /api/admin/processes lists only what the user manages (server/ownership.js manages()).
const ADMIN_PROCESSES = [
  { key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận sinh viên', version: 3, deployedAt: ago(48), running: 12, managers: ['ctsv'] },
  { key: 'duyet-de-cuong', name: 'Duyệt đề cương học phần', version: 1, deployedAt: ago(30), running: 4, managers: ['phong-dao-tao'] },
  { key: 'duyet-to-trinh', name: 'Duyệt tờ trình chi', version: 1, deployedAt: ago(30), running: 2, managers: ['ban-giam-doc'] },
]
export const manages = (who, managers) => {
  const own = USERS[who].realm_access.roles
  return own.includes('quan-tri-quy-trinh') && (managers.length === 0 || managers.some((g) => own.includes(g)))
}
export const adminProcesses = (who = 'admin') => ADMIN_PROCESSES.filter((p) => manages(who, p.managers))

// The words ownership.uploadRefusal gives when the uploaded files replace a process someone else manages; null if allowed.
export function uploadRefusal(who, files) {
  const deployed = ADMIN_PROCESSES.find((p) => files.some((f) => String(f.name).startsWith(p.key)))
  if (!deployed || manages(who, deployed.managers)) return null
  const label = (g) => roles().find((r) => r.ma === g)?.ten ?? g
  return `Quy trình ${deployed.key} do nhóm ${deployed.managers.map(label).join(', ')} quản lý`
}

export const preflight = (values) => {
  const missing = processes[0].fields.filter((f) => f.required && !String(values[f.id] ?? '').trim()).map((f) => ({ id: f.id, name: f.name }))
  return { missing, verdict: missing.length ? 'khong-kha-dung' : 'hop-le', review: missing.length ? 'Chưa đủ thông tin để kiểm tra điều kiện.' : 'Đủ điều kiện theo hồ sơ; ghi chú không có điểm bất thường.', nextSteps: missing.length ? [] : ['Gửi đề nghị để Phòng CTSV duyệt.'] }
}

export const verify = (status) => status === 'khong-ton-tai' ? { status } : {
  status, doc_type_label: 'Giấy xác nhận sinh viên · Vay vốn', name_short: 'Nguyễn V. A.', student_tail: '0001', school_name: 'Trường Đại học Mẫu',
  issued_at: ago(240), expires_at: ago(status === 'het-han' ? 24 : -480), revoked_at: status === 'da-thu-hoi' ? ago(5) : null, pdf_sha256: 'a'.repeat(64),
}

// /api/overview for the four views (server/overview.js summarize). Figures for the period scale with days / 30, so the
// 7 / 30 / 90 day choice visibly changes them; ?empty=1 gives what an account with no history sees.
const VN_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' })
const dayLabels = (days) => {
  const [y, m, d] = VN_DAY.format(new Date()).split('-').map(Number)
  const last = Date.UTC(y, m - 1, d)
  return Array.from({ length: days }, (_, i) => new Date(last - (days - 1 - i) * 864e5).toISOString().slice(0, 10))
}
const trendOf = (cur, prev) => ({ prev, pct: prev > 0 ? Math.round(((cur - prev) / prev) * 100) || 0 : null })
const statCard = (id, label, value, { note = null, trend = null } = {}) => ({ id, label, value, note, trend })
const REVIEWER_SCOPE = { ctsv: ['xac-nhan-sinh-vien'], tp: ['duyet-to-trinh'] }
// Per process over 30 days: [running, approved, rejected, avgHours, aiWarnRate]. de-nghi-khac has ended nothing yet.
const PER_PROCESS = {
  'xac-nhan-sinh-vien': [12, 46, 9, 20.5, 18],
  'duyet-de-cuong': [4, 11, 2, 61.2, 9],
  'duyet-to-trinh': [2, 7, 1, 33.8, 25],
  'de-nghi-khac': [1, 0, 0, null, null],
}
// Decisions and document events, each tagged with its process: an account sees only those of the processes in its
// scope (overview.js activityOf reads the instances and documents already narrowed to that scope).
const XN = 'xac-nhan-sinh-vien'
const DC = 'duyet-de-cuong'
const TT = 'duyet-to-trinh'
const ACTIVITY = [
  [1, TT, 'Phạm Trưởng Phòng đã duyệt "Tờ trình mua văn phòng phẩm quý 3"'],
  [1.5, XN, 'Trần Thị Bình đã duyệt "Giấy xác nhận vay vốn ngân hàng chính sách"'],
  [3, XN, 'Cấp Giấy xác nhận sinh viên · Vay vốn'],
  [4, TT, 'Cấp Phiếu phê duyệt tờ trình'],
  [6, XN, 'Trần Thị Bình yêu cầu bổ sung "Giấy xác nhận để hoãn nghĩa vụ quân sự"'],
  [7, DC, 'Quản trị Đào tạo đã duyệt "Đề cương học phần Cơ sở dữ liệu (INT2211)"'],
  [9, DC, 'Cấp Quyết định ban hành đề cương học phần'],
  [12, DC, 'Lê Văn Cường đã duyệt "Đề cương học phần Cơ sở dữ liệu (INT2211)"'],
  [15, TT, 'Nguyễn Hiệu Trưởng đã từ chối "Tờ trình thuê xe đưa đón hội thảo"'],
  [20, XN, 'Trần Thị Bình đã từ chối "Giấy xác nhận vay vốn học kỳ 1"'],
  [24, TT, 'Phạm Trưởng Phòng yêu cầu bổ sung "Tờ trình sửa điều hòa phòng họp tầng 3"'],
  [26, XN, 'Thu hồi Giấy xác nhận sinh viên · Vay vốn'],
  [30, DC, 'Quản trị Đào tạo yêu cầu bổ sung "Đề cương học phần Quản trị dự án phần mềm (INT3117)"'],
  [40, XN, 'Trần Thị Bình đã duyệt "Giấy xác nhận đi xe buýt"'],
]
const scopedActivity = (scope) => ACTIVITY.filter(([, key]) => scope.includes(key)).slice(0, 8).map(([h, , text]) => ({ at: ago(h), text }))

// The requester's milestones, worded like overview.js activityOf, from the same timelines the tracking page shows.
function requesterActivity() {
  const items = requests().flatMap((r) => {
    const t = timeline(r.process_instance_id)
    const steps = t.steps.filter((st) => st.state === 'done' && st.at)
    return [
      { at: r.created_at, text: `Bạn gửi "${r.title}"` },
      ...steps.map((st) => ({ at: st.at, text: `${st.name}: ${st.byName ?? st.by} ${VERB[st.decision]}` })),
      ...r.revisions.map((rev) => ({ at: rev.at, text: `Bạn bổ sung "${r.title}"` })),
      ...(r.done && steps.length ? [{ at: new Date(Date.parse(steps.at(-1).at) + 36e4).toISOString(), text: `"${r.title}" đã kết thúc` }] : []),
    ]
  })
  return items.sort((x, y) => Date.parse(y.at) - Date.parse(x.at)).slice(0, 8)
}

export function overview(who, days, empty = false) {
  const view = who === 'admin' || who === 'qtdt' ? 'admin' : who === 'lead' ? 'leader' : who === 'sv' ? 'requester' : 'reviewer'
  const k = days / 30
  const period = (n) => (empty ? 0 : Math.round(n * k))
  const now = (n) => (empty ? 0 : n)
  const trended = (id, label, cur30, prev30) => {
    const value = period(cur30)
    return statCard(id, label, value, { trend: trendOf(value, period(prev30)) })
  }
  const scope = view === 'leader' ? Object.keys(PER_PROCESS)
    : view === 'admin' ? adminProcesses(who).map((p) => p.key)
    : REVIEWER_SCOPE[who] ?? []
  const activity = empty ? [] : view === 'requester' ? requesterActivity() : scopedActivity(scope)
  const names = Object.fromEntries(processes.map((p) => [p.key, p.name]))
  const table = scope.map((key) => {
    const [running, approved, rejected, avgHours, aiWarnRate] = PER_PROCESS[key]
    return { key, name: names[key], running: now(running), approved: period(approved), rejected: period(rejected), avgHours: empty ? null : avgHours, aiWarnRate: empty ? null : aiWarnRate }
  })
  const total = (r) => r.approved + r.rejected + r.running
  const bars = { kind: 'bars', rows: [...table].sort((a, b) => total(b) - total(a)).map(({ key, name, approved, rejected, running }) => ({ key, name, approved, rejected, running })) }
  const base = { view, days, limited: false, cards: [], chart: null, progress: null, table: null, quotas: null, activity }

  if (view === 'requester') {
    const open = empty ? [] : requests().filter((r) => !r.done)
    return {
      ...base,
      cards: [
        statCard('running', 'Đề nghị đang xử lý', open.length),
        statCard('supplement', 'Cần tôi bổ sung', now(tasks('sv').length)),
        statCard('validDocs', 'Văn bản còn hiệu lực', now(documents(USERS.sv.preferred_username).filter((d) => d.status === 'hop-le').length)),
        trended('finished', 'Đề nghị kết thúc trong kỳ', 3, 0),
      ],
      progress: open.map((r) => {
        const t = timeline(r.process_instance_id)
        return { processInstanceId: t.processInstanceId, title: t.title, process: t.process, current: t.steps.find((st) => st.state === 'current').name, ...t.progress }
      }),
    }
  }
  if (view === 'reviewer') {
    const waiting = empty ? [] : tasks(who)
    const stale = waiting.filter((t) => Date.parse(t.createTime) < Date.now() - 72 * 3600e3).length
    const labels = dayLabels(days)
    const series = (f) => labels.map((_, i) => (empty ? 0 : f(i)))
    const incoming = series((i) => (i * 7 + 3) % 5)
    const handledValues = series((i) => (i * 3 + 1) % 4)
    const handled = handledValues.reduce((a, b) => a + b, 0)
    return {
      ...base,
      cards: [
        statCard('waiting', 'Việc đang chờ tôi', waiting.length, { note: stale > 0 ? `${stale} việc quá 3 ngày` : null }),
        statCard('quick', 'AI đánh giá "Hợp lệ", duyệt nhanh được', waiting.filter((t) => t.aiVerdict === 'hop-le').length),
        statCard('handled', 'Tôi đã xử lý trong kỳ', handled, { trend: trendOf(handled, period(38)) }),
        trended('issued', 'Văn bản nhóm tôi cấp trong kỳ', 31, 0),
      ],
      chart: { kind: 'lines', labels, series: [{ id: 'incoming', label: 'Hồ sơ đến', values: incoming }, { id: 'handled', label: 'Đã xử lý', values: handledValues }] },
      table,
    }
  }
  const stale = empty ? 0 : view === 'leader' ? 5 : 2
  const finished = table.reduce((n, r) => n + r.approved + r.rejected, 0)
  const issued = table.reduce((n, r) => n + r.approved, 0)
  return {
    ...base,
    cards: [
      statCard('running', 'Hồ sơ đang chạy', table.reduce((n, r) => n + r.running, 0)),
      statCard('stale', 'Hồ sơ chờ quá 3 ngày', stale),
      statCard('finished', 'Hồ sơ kết thúc trong kỳ', finished, { trend: trendOf(finished, view === 'leader' ? period(62) : 0) }),
      statCard('issued', 'Văn bản đã cấp trong kỳ', issued, { trend: trendOf(issued, period(48)) }),
    ],
    chart: bars,
    table,
    quotas: view === 'leader'
      ? (empty ? [] : [['hcth', 18500000, 50000000], ['qtvt', 29200000, 30000000], ['khoa-cntt', 7000000, 40000000]]
        .map(([unit, used, limit]) => ({ unit, used, limit, left: limit - used })))
      : null,
  }
}

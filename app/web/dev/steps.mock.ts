// SPDX-License-Identifier: Apache-2.0
// ?mau=1: one waiting step of every kind the everyday inboxes do not hold, to see how each is decided: an own request, a step that needs a
// passkey, more than three choices with a field of its own, a long name, and the steps of the data confirmations (server/ekg/lien-thong.ts).
import { taskDetail, tasks, type MockTask } from './fixtures.ts'

type Field = { id: string; name: string; type: string; required: boolean; readable: boolean; writable: boolean; value: string; enumValues?: { id: string; name: string }[] }
type Sample = { row: MockTask; detail: Record<string, unknown>; proposal?: Record<string, unknown> }
const field = (id: string, name: string, more: Partial<Field> = {}): Field => ({ id, name, type: 'string', required: false, readable: true, writable: true, value: '', ...more })
const decision = (...choices: [string, string][]) => field('decision', 'Quyết định', { type: 'enum', required: true, enumValues: choices.map(([id, name]) => ({ id, name })) })
const REVIEW: [string, string][] = [['duyet', 'Duyệt'], ['bo-sung', 'Yêu cầu bổ sung'], ['tu-choi', 'Từ chối']]

const base = (): MockTask => tasks('tp').find((t) => t.id === 'task-hc1')!
function sample(id: string, row: Partial<MockTask>, detail: Record<string, unknown>): Sample {
  const made = { ...base(), id, ...row }
  return { row: made, detail: { ...taskDetail('task-hc1'), id, processInstanceId: 'ho-so-' + id, taskDefinitionKey: made.taskDefinitionKey, name: made.name, process: made.process, processKey: made.processKey,
    initiator: made.initiator, initiatorName: made.initiatorName, ...(row.title && { details: [{ id: 'title', name: 'Nội dung', value: row.title }] }), ...detail } }
}
// A confirmation has no sender, no rules and no opinion.
const confirm = (id: string, key: string, name: string, title: string, form: Field[], proposal: Record<string, unknown>): Sample => ({
  ...sample(id, { taskDefinitionKey: key, name, title, processKey: 'xac-nhan-lien-thong', process: 'Xác nhận liên thông dữ liệu', initiator: undefined as unknown as string, initiatorName: null, aiVerdict: '', review: true },
    { form, details: [], ai: null, rule: null, ruleReasons: null, linked: [], lastComment: null, changes: [], revisions: [] }), proposal })
const TICKET = { id: 44, ma: 'PH-0044', view: 'ngoai_van_phong_pham', nguon: 'Văn phòng phẩm', phongBan: 'Phòng Hành chính - Tổng hợp', donVi: 'hcth', thaoTac: 'sua', khoa: { cot: 'ma_ncc', nhan: 'Mã nhà cung cấp', giaTri: 'NCC-07' },
  truong: [{ cot: 'so_tk', nhan: 'Số tài khoản', cu: '190355550770', moi: '190355550777', khaiNiem: 'bankAccount' }], lyDo: { loai: 'ho-so', tieuDe: 'Đổi tài khoản Công ty In Mẫu', nguoiDuyet: 'tp.hcth' },
  hoSo: 'pi-5', trangThai: 'cho-xac-nhan', muc: 'tep', taoLuc: new Date().toISOString(), doiLuc: null, khopLuc: null, khopBan: null, loiNhan: null, guiLoi: null, quaHan: false, nhatKy: [] }

export function stepSamples(): Sample[] {
  const long = 'Tờ trình đề nghị phê duyệt chủ trương tổ chức chuỗi hội thảo khoa học quốc tế về chuyển đổi số trong giáo dục đại học năm học 2026 - 2027 tại cơ sở chính và hai phân hiệu'
  return [
    sample('task-mau-cua-toi', { title: 'Đề nghị sửa cửa phòng họp tầng 2', initiator: 'tp.hcth', initiatorName: 'Trần Văn Hùng', ownRequest: true, aiVerdict: '' }, { ownRequest: true, ownRequestNote: 'Người khác trong nhóm sẽ duyệt.', ai: null }),
    sample('task-mau-van-tay', { title: 'Đề nghị mở két hồ sơ mật' }, { needsPasskey: true }),
    sample('task-mau-nhieu', { title: long, name: 'Hội đồng khoa học xét duyệt đề nghị' }, { form: [decision(...REVIEW, ['chuyen-hoi-dong', 'Chuyển hội đồng xét'], ['tam-hoan', 'Tạm hoãn đến kỳ sau']),
      field('soQuyetDinh', 'Số quyết định', { required: true }), field('comment', 'Ý kiến')] }),
    confirm('task-mau-phieu', 'confirmTicket', 'Xác nhận thay đổi dữ liệu', 'Đổi số tài khoản của nhà cung cấp NCC-07', [decision(['ap-dung', 'Đồng ý thay đổi'], ['tu-choi', 'Không đồng ý']), field('lyDo', 'Lý do (bắt buộc khi không đồng ý)')],
      { id: 44, loai: 'phieu', state: 'cho-xac-nhan', buoc: 'confirmTicket', laChu: true, apNgay: false, phieu: TICKET }),
    confirm('task-mau-gop', 'confirmMatch', 'Xác nhận nhà cung cấp', 'Xác nhận nhà cung cấp: “Phan mem Van Khe” (Kho vận)', [decision(['dong-y', 'Đúng là nhà cung cấp này'], ['khong-phai', 'Không phải']), field('ungVien', 'Nhà cung cấp được chọn')],
      { id: 7, loai: 'gop', state: 'mo', subject: { department: 'Kho vận', name: 'Phan mem Van Khe', id: 'TS-003' }, candidates: [
        { key: 'Vendor:mst:9900100001', label: 'Công ty TNHH Phần mềm Vân Khê (mẫu)', reason: 'Trùng 4/4 từ sau khi bỏ dấu', members: [{ view: 'mh_ncc', id: 'NCC-01', department: 'Phòng Mua hàng', name: 'Công ty TNHH Phần mềm Vân Khê (mẫu)' }] },
        { key: 'Vendor:mst:9900100002', label: 'Công ty Vân Khê Media (mẫu)', reason: 'Trùng 2/4 từ', members: [{ view: 'kt_doi_tuong', id: 'DT-009', department: 'Phòng Kế toán', name: 'VAN KHE MEDIA' }] }] }),
    confirm('task-mau-mot', 'applyOwn', 'Sửa trong phần mềm của phòng', 'Sửa số tài khoản của nhà cung cấp NCC-07', [decision(['da-sua', 'Đã sửa, chờ PlacetFlow đọc lại'])],
      { id: 44, loai: 'phieu', state: 'dang-ap-dung', buoc: 'applyOwn', laChu: true, apNgay: false, phieu: { ...TICKET, trangThai: 'dang-ap-dung' } }),
  ]
}

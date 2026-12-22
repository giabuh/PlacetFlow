// SPDX-License-Identifier: Apache-2.0
// One application that uses everything a package has to carry or leave behind. Every value that belongs to one
// organization contains "canary", so a test can look for it in what is shared.
import type { CanvasEdge, CanvasField, CanvasGraph, CanvasNode } from '../../canvas/types.ts'
import { APPROVED_END_ID, REJECTED_END_ID } from '../../workflow/progress.ts'
import { defaultWorkspace } from '../workspace.ts'

export const REGISTER = 'ca4a7700-0000-4000-8000-00000000c0de'
export const registers = [{ id: REGISTER, name: 'Danh mục vật tư', fields: [
  { name: 'Tên vật tư', type: 'text' as const, required: true }, { name: 'Đơn giá', type: 'number' as const, required: false }] }]
export const plugins = [{ id: 'mst-check', version: '1.4.0' }]
export const sources = {
  canary_nhan_su: { view: 'canary_nhan_su', nhan: 'Nhân sự', phong_ban: 'Nhân sự', ca_nhan: false, cot_nhom_duyet: [],
    cot: { ma_nv: { nhan: 'Mã', kieu: 'text', thu_tu: 1 }, chuc_vu: { nhan: 'Chức vụ', kieu: 'text', thu_tu: 2 } } },
  canary_kho: { view: 'canary_kho', nhan: 'Kho', phong_ban: 'Kho', ca_nhan: false, cot_nhom_duyet: [],
    cot: { ma_phieu: { nhan: 'Mã', kieu: 'text', thu_tu: 1 }, trang_thai: { nhan: 'Trạng thái', kieu: 'text', thu_tu: 2 }, bo_phan: { nhan: 'Bộ phận', kieu: 'text', thu_tu: 3 } } },
}

const field = (id: string, name: string, type: CanvasField['type'] = 'string', more: Partial<CanvasField> = {}): CanvasField => ({ id, name, type, required: true, ...more })
const shift = (): CanvasField => field('ca', 'Ca nhận hàng', 'enum', { values: [{ id: 'trong', name: 'Trong giờ' }, { id: 'ngoai', name: 'Ngoài giờ' }] })

export function purchase(): CanvasGraph {
  let x = 0
  const base = (id: string, name: string, parts: CanvasNode['parts'] = {}) => ({ id, name, position: { x: 280 * x++, y: 80 }, size: { w: 240, h: 96 }, doc: 'Hỏi canary khi vướng', parts, timer: null })
  const edge = (id: string, source: string, port: string, target: string, label = ''): CanvasEdge => ({ id, source, port, target, label })
  const nodes: CanvasNode[] = [
    { ...base('start', 'Đề nghị mua'), kind: 'start', props: { fields: [field('title', 'Nội dung'), field('soTien', 'Số tiền', 'long'),
      field('maNv', 'Mã nhân viên', 'string', { hint: 'Ghi trên thẻ' }), field('mst', 'Mã số thuế'), shift()] } },
    { ...base('approval1', 'Duyệt mua', { gateway: 'approval1Gw', doneFlow: 'approval1Done' }), kind: 'approval',
      props: { groups: null, groupFrom: 'capDuyet', decisions: ['duyet', 'tu-choi', 'bo-sung'], exceptionNote: false, confirm: null } },
    { ...base(APPROVED_END_ID, 'Đã mua'), kind: 'end', props: { outcome: 'approved' } },
    { ...base(REJECTED_END_ID, 'Không mua'), kind: 'end', props: { outcome: 'rejected' } },
    { ...base('gw1', 'Cần giám đốc?'), kind: 'branch', props: { rows: [{ id: 'r1', when: [{ var: 'capDuyet', op: '==', value: 'canary-giam-doc' }], reason: '' }], otherwise: true } },
    { ...base('lookup1', 'Tra nhân sự'), kind: 'lookup', props: {} },
    { ...base('plugin1', 'Kiểm tra mã số thuế', { gateway: 'plugin1Gw', toFlow: 'plugin1Done', ports: ['valid', 'invalid'] }), kind: 'plugin',
      props: { plugin: 'mst-check', major: 1, config: { endpoint: 'https://canary.example/api', retries: 3, chatId: 987654321 }, inputs: { taxCode: 'mst' } } },
    { ...base('revise1', 'Bổ sung'), kind: 'revise', props: { fields: [field('soTien', 'Số tiền', 'long')] } },
    { ...base('rule1', 'Tính cấp duyệt'), kind: 'rule', props: { table: 'muaHang_t1' } },
    { ...base('staff1', 'Nhận hàng'), kind: 'staff', props: { groups: ['canary-kho'], groupFrom: null, fields: [field('daNhan', 'Số lượng nhận', 'long')], reads: ['title', 'ca'] } },
    { ...base('staff2', 'Cất hàng'), kind: 'staff', props: { groups: ['canary-doi-a', 'canary-doi-b'], groupFrom: null, fields: [field('viTri', 'Vị trí')] } },
    { ...base('write1', 'Ghi vào kho'), kind: 'write', props: { view: 'canary_kho', op: 'them', key: { column: 'ma_phieu', from: 'title' },
      fields: [{ column: 'trang_thai', from: null, value: 'da-nhan' }, { column: 'bo_phan', from: null, value: 'canary-kho' }] } },
  ]
  return {
    format: 'placetflow-canvas/1',
    process: { key: 'mua-hang', keySource: 'imported', name: 'Mua hàng', description: 'Đề nghị, duyệt và nhận hàng', department: 'Phòng canary',
      managers: ['canary-quan-ly'], starters: ['canary-nhan-vien', 'canary-kho'],
      licence: { id: 'Apache-2.0', copyright: ['2026 PlacetFlow <canary@example.com>'] }, doc: 'Liên hệ canary',
      workspace: { ...defaultWorkspace(), subject: 'Đề nghị', create: 'Tạo đề nghị', view: 'board', registers: [REGISTER], workflows: ['canary-bao-tri', 'mua-hang'],
        record: { register: REGISTER, code: 'mst', columns: { 0: 'title', 1: 'soTien' } },
        pages: [
          { id: 'step-staff1', kind: 'step', step: 'staff1', title: 'Nhận hàng', audience: [], nav: false, blocks: [
            { id: 'box', type: 'section', title: 'Kiểm đếm', children: [{ id: 'form', type: 'form', fields: { labels: { daNhan: 'Đếm được' } } }] }] },
          { id: 'kho', kind: 'custom', title: 'Bảng kho', audience: ['canary-kho', 'canary-xem'], nav: true, blocks: [
            { id: 'cho', type: 'records', view: 'board', stages: ['staff1'], when: [{ field: 'ca', op: 'eq', value: 'trong' }] },
            { id: 'vat-tu', type: 'register', register: REGISTER },
            { id: 'tab', type: 'tabs', children: [{ id: 'bao-tri', type: 'button', title: 'Báo hỏng', action: { kind: 'start', workflow: 'canary-bao-tri', map: { thietBi: 'title' } } }] },
            { id: 'them', type: 'button', title: 'Mua thêm', action: { kind: 'start', workflow: 'mua-hang', map: { title: 'title' } } }] },
        ] } },
    layout: 'di', viewOnly: null,
    lookups: [{ order: 1, name: 'nv', view: 'canary_nhan_su', column: 'ma_nv', from: 'maNv' }],
    tables: [{ key: 'muaHang_t1', file: 't1', fileId: 'muaHangT1', fileName: 'Cấp duyệt', name: 'Cấp duyệt', hit: 'FIRST', role: 'value',
      inputs: [{ var: 'soTien', type: 'number', label: 'Số tiền' }, { var: 'nv_chuc_vu', type: 'string', label: 'Chức vụ' }, { var: 'nv_found', type: 'boolean', label: 'Tìm thấy' }],
      outputs: [{ name: 'capDuyet', type: 'string', label: 'Cấp duyệt', values: [
        { from: 'group', code: 'canary-truong-phong', label: 'Trưởng phòng canary' }, { from: 'group', code: 'canary-giam-doc', label: 'Giám đốc canary' }] }],
      rows: [{ id: 'r1', cells: ['< 5000000', '-', '-'], out: ['"canary-truong-phong"'], note: 'canary quyết năm ngoái' },
        { id: 'r2', cells: ['-', '== "canary-giam-doc"', '== true'], out: ['"canary-giam-doc"'], note: '' },
        { id: 'r3', cells: ['-', '-', '-'], out: ['"canary-giam-doc"'], note: '' }] }],
    screening: null, document: null, nodes,
    edges: [
      edge('f1', 'start', 'out', 'lookup1'), edge('f13', 'approval1', 'duyet', 'staff1', 'Duyệt'), edge('f7', 'approval1', 'tu-choi', REJECTED_END_ID, 'Từ chối'),
      edge('f8', 'approval1', 'bo-sung', 'revise1', 'Bổ sung'), edge('f3', 'gw1', 'r1', 'plugin1', 'Có'), edge('f4', 'gw1', 'otherwise', 'approval1', 'Không'),
      edge('f2', 'lookup1', 'out', 'rule1'), edge('f5', 'plugin1', 'valid', 'approval1'), edge('f6', 'plugin1', 'invalid', REJECTED_END_ID),
      edge('f9', 'revise1', 'out', 'rule1'), edge('f10', 'rule1', 'out', 'gw1'), edge('f11', 'staff1', 'out', 'staff2'), edge('f12', 'staff2', 'out', 'write1'),
      edge('f14', 'write1', 'out', APPROVED_END_ID)],
    notes: [{ id: 'note1', text: 'Gọi canary 0912 345 678', position: { x: 0, y: 0 }, size: { w: 200, h: 90 }, attachedTo: null, linkId: null }],
    groups: [], ungrouped: [], imports: null, dropped: ['Chú thích: canary'],
  }
}

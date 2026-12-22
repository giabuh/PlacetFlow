// SPDX-License-Identifier: Apache-2.0
// A workflow no enrollment schema could describe: a rule table, a branch on its result, an approval and a staff step.
import type { CanvasGraph } from '../../canvas/types.ts'

const base = (id: string, name: string, x: number) => ({ id, name, position: { x, y: 0 }, size: { w: 240, h: 96 }, doc: '', parts: {}, timer: null })
export const branching = (): CanvasGraph => ({
  format: 'placetflow-canvas/1',
  process: { key: 'muon-thiet-bi', keySource: 'imported', name: 'Mượn thiết bị', description: '', department: '', managers: ['quan-ly'], starters: null, licence: null, doc: '' },
  layout: 'di', viewOnly: null, lookups: [], screening: null, document: null,
  tables: [{ key: 'muonThietBi_mucDo', file: 'muc-do', fileId: 'muonThietBiMucDo', fileName: 'Mức độ', name: 'Mức độ', hit: 'FIRST', role: 'value',
    inputs: [{ var: 'quantity', type: 'number', label: 'Số lượng' }],
    outputs: [{ name: 'large', type: 'boolean', label: 'Số lượng lớn' }],
    rows: [{ id: 'r1', cells: ['> 10'], out: ['true'], note: '' }, { id: 'r2', cells: ['-'], out: ['false'], note: '' }] }],
  nodes: [
    { ...base('start', 'Đề nghị mượn', 0), kind: 'start', props: { fields: [
      { id: 'title', name: 'Thiết bị', type: 'string', required: true }, { id: 'quantity', name: 'Số lượng', type: 'long', required: true }] } },
    { ...base('rule1', 'Xét mức độ', 280), kind: 'rule', props: { table: 'muonThietBi_mucDo' } },
    { ...base('gw1', 'Có cần duyệt?', 560), kind: 'branch', props: { rows: [{ id: 'r1', when: [{ var: 'large', op: '==', value: true }], reason: '' }], otherwise: true } },
    { ...base('approval1', 'Kiểm soát duyệt', 840), kind: 'approval', parts: { gateway: 'approval1Gw', doneFlow: 'approval1Done' },
      props: { groups: ['kiem-soat'], groupFrom: null, decisions: ['duyet', 'tu-choi'], exceptionNote: false, confirm: null } },
    { ...base('staff1', 'Giao thiết bị', 1120), kind: 'staff', props: { groups: ['kho'], groupFrom: null, fields: [{ id: 'serial', name: 'Số máy', type: 'string', required: true }] } },
    { ...base('end-approved', 'Đã giao', 1400), kind: 'end', props: { outcome: 'approved' } },
    { ...base('end-rejected', 'Từ chối', 1400), kind: 'end', props: { outcome: 'rejected' } },
  ],
  edges: [
    { id: 'f1', source: 'start', port: 'out', target: 'rule1', label: '' },
    { id: 'f2', source: 'rule1', port: 'out', target: 'gw1', label: '' },
    { id: 'f3', source: 'gw1', port: 'r1', target: 'approval1', label: '' },
    { id: 'f4', source: 'gw1', port: 'otherwise', target: 'staff1', label: '' },
    { id: 'f5', source: 'approval1', port: 'duyet', target: 'staff1', label: '' },
    { id: 'f6', source: 'approval1', port: 'tu-choi', target: 'end-rejected', label: '' },
    { id: 'f7', source: 'staff1', port: 'out', target: 'end-approved', label: '' },
  ],
  notes: [], groups: [], imports: null, dropped: [],
})

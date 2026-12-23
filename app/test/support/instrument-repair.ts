// SPDX-License-Identifier: Apache-2.0
// An application no template, fixture or demo knows: a workshop repairs old string instruments. A light case skips two steps, one step sees
// only part of the case, cases belong to a register of instruments, and two pages are the administrator's own.
import type { Book } from '../../server/registers/model.ts'
import type { CanvasField, CanvasGraph, CanvasNode } from '../../server/canvas/types.ts'
import { defaultWorkspace } from '../../server/studio/workspace.ts'

export const instruments: Omit<Book, 'owner'> = { id: '5d0c7a52-7c1e-4b0b-9a57-3f1f7a1c9e10', name: 'Đàn đã nhận', parent: null, reader: null, editor: null, revision: 1,
  fields: [{ name: 'Tên đàn', type: 'text', required: true }, { name: 'Tuổi đàn', type: 'number', required: false }] }

export function instrumentRepair({ manager, starter, steps }: { manager: string; starter: string; steps: string[] }): CanvasGraph {
  const field = (id: string, name: string, type: CanvasField['type'] = 'string'): CanvasField => ({ id, name, type, required: true })
  const at = (id: string, name: string, i: number, parts = {}) => ({ id, name, position: { x: 300 * i, y: 80 }, size: { w: 240, h: 96 }, doc: '', parts, timer: null })
  const nodes: CanvasNode[] = [
    { ...at('nhanDan', 'Nhận đàn', 0), kind: 'start', props: { fields: [field('title', 'Tên đàn'), field('soKhung', 'Số khắc trong thùng'), field('namTuoi', 'Tuổi đàn', 'long'), field('ngayHen', 'Hẹn trả ngày', 'date'),
      { ...field('dayDan', 'Loại dây', 'enum'), values: [{ id: 'to', name: 'Dây tơ' }, { id: 'thep', name: 'Dây thép' }] }] } },
    { ...at('goThu', 'Gõ thử thùng đàn', 1), kind: 'staff', props: { groups: [steps[0]], groupFrom: null, fields: [field('vetNut', 'Số vết nứt', 'long')] } },
    { ...at('nutNhieu', 'Nứt nhiều?', 2), kind: 'branch', props: { rows: [{ id: 'nang', when: [{ var: 'vetNut', op: '>', value: 3 }], reason: '' }], otherwise: true } },
    { ...at('hoiThay', 'Hỏi thợ cả', 3, { gateway: 'hoiThayGw', doneFlow: 'hoiThayDone' }), kind: 'approval', props: { groups: [steps[1]], groupFrom: null, decisions: ['duyet', 'tu-choi'], exceptionNote: false, confirm: null } },
    { ...at('vaMat', 'Vá mặt đàn', 4), kind: 'staff', props: { groups: [steps[2]], groupFrom: null, fields: [field('loaiGo', 'Gỗ dùng để vá')] } },
    { ...at('lenDay', 'Lên dây và chỉnh âm', 5), kind: 'staff', props: { groups: [steps[3]], groupFrom: null, fields: [field('caoDo', 'Cao độ dây chủ', 'long')], reads: ['title', 'dayDan', 'vetNut'] } },
    { ...at('end-approved', 'Đã trả đàn', 6), kind: 'end', props: { outcome: 'approved' } },
    { ...at('end-rejected', 'Không sửa được', 4), kind: 'end', props: { outcome: 'rejected' } },
  ]
  const links = [['nhanDan', 'out', 'goThu'], ['goThu', 'out', 'nutNhieu'], ['nutNhieu', 'nang', 'hoiThay'], ['nutNhieu', 'otherwise', 'lenDay'],
    ['hoiThay', 'duyet', 'vaMat'], ['hoiThay', 'tu-choi', 'end-rejected'], ['vaMat', 'out', 'lenDay'], ['lenDay', 'out', 'end-approved']]
  return {
    format: 'placetflow-canvas/1',
    process: { key: 'sua-dan', keySource: 'imported', name: 'Sửa đàn cổ', description: 'Nhận, sửa và trả nhạc cụ', department: '', managers: [manager], starters: [starter], licence: null, doc: '',
      workspace: { ...defaultWorkspace(), subject: 'Cây đàn', create: 'Nhận đàn mới', palette: 'indigo', registers: [instruments.id], record: { register: instruments.id, code: 'soKhung', columns: { 0: 'title', 1: 'namTuoi' } },
        pages: [
          { id: 'ban-chinh-am', kind: 'step', step: 'lenDay', title: 'Bàn chỉnh âm', audience: [], nav: false, blocks: [
            { id: 'xem', type: 'summary' }, { id: 'nhap', type: 'form', fields: { labels: { caoDo: 'Cao độ đo được' } } }] },
          { id: 'ke-dan', kind: 'custom', title: 'Kệ đàn', audience: [], nav: true, blocks: [
            { id: 'tuoi', type: 'stats', measure: { sum: 'namTuoi' } }, { id: 'dan', type: 'records', view: 'board' }, { id: 'so', type: 'register', register: instruments.id }] },
        ] } },
    layout: 'di', viewOnly: null, lookups: [], tables: [], screening: null, document: null, nodes,
    edges: links.map(([source, port, target], i) => ({ id: 'f' + i, source, port, target, label: '' })),
    notes: [], groups: [], imports: null, dropped: [],
  }
}

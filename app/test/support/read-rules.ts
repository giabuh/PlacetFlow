// SPDX-License-Identifier: Apache-2.0
// One application in two deployed versions: every step reads everything in OPEN_DEF, step "kiem" reads nothing but `reads` in
// RULED_DEF. A channel that asked the newest version about an older case, or the reverse, answers wrongly with one of them.
import { defaultWorkspace } from '../../server/studio/workspace.ts'
import { parseXml } from '../../server/workflow/bpmn.ts'
import { createShown } from '../../server/workspaces/shown.ts'

export const KEY = 'don-mau'
export const OPEN_DEF = KEY + ':1:a'
export const RULED_DEF = KEY + ':2:b'
export const CASE = '9f3a21bc-0000-11f1-8000-000000000001'
export const LABEL = 'Đơn mẫu, mã 9f3a21bc'
export const SECRET = 'SECRET-title'

const object = (id: string, value: string) => `<dataObject id="${id}" name="${id}"><extensionElements><flowable:value>${value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</flowable:value></extensionElements></dataObject>`
const review = (id: string, name: string, group: string) => `<userTask id="${id}" name="${name}" flowable:candidateGroups="${group}"><extensionElements><flowable:formProperty id="decision" type="enum" required="true"><flowable:value id="duyet" name="Duyệt"/><flowable:value id="tu-choi" name="Từ chối"/></flowable:formProperty><flowable:formProperty id="comment" type="string"/></extensionElements></userTask>`

export function xmlOf(definition: string, { reads = [] as string[], managers = 'nhom-quan-ly', objects = {} as Record<string, string> } = {}): string {
  const rules = definition === RULED_DEF ? object('taskFields', JSON.stringify({ kiem: { read: reads, write: ['decision', 'comment'] } })) : ''
  return `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="x"><process id="${KEY}" name="Quy trình mẫu">
${object('giaoDien', JSON.stringify({ ...defaultWorkspace(), subject: 'Đơn mẫu' }))}${object('quanLyNhom', managers)}${rules}${Object.entries(objects).map(([k, v]) => object(k, v)).join('')}
<startEvent id="s"><extensionElements><flowable:formProperty id="title" name="Tiêu đề" type="string" required="true"/><flowable:formProperty id="soTien" name="Số tiền" type="long"/><flowable:formProperty id="donVi" name="Đơn vị" type="string"/></extensionElements></startEvent>
${review('kiem', 'Kiểm tra', 'nhom-kiem')}${review('ky', 'Ký', 'nhom-ky')}<endEvent id="end-approved"/><endEvent id="end-rejected"/>
<sequenceFlow id="f1" sourceRef="s" targetRef="kiem"/><sequenceFlow id="f2" sourceRef="kiem" targetRef="ky"/><sequenceFlow id="f3" sourceRef="ky" targetRef="end-approved"/></process></definitions>`
}

export const definitionOfPath = (path: string): string => decodeURIComponent(path.split('/process-definitions/')[1]!.split('/')[0]!)
export const shownOf = (opts?: Parameters<typeof xmlOf>[1]) => createShown({ bffToken: async () => 'svc', words: async () => ({}), log: { warn() {} },
  definitionXml: async (_svc, id) => { if (id !== OPEN_DEF && id !== RULED_DEF) throw new Error('no such definition'); return parseXml(xmlOf(id, opts)) } })

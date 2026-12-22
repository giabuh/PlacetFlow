// SPDX-License-Identifier: Apache-2.0
import { HttpError } from '../../errors.ts'
import { esc } from '../../builder/build.ts'
import { extractChild } from '../../canvas/child.ts'
import { pinDecisions } from '../../workflow/deploy.ts'
import { manages } from '../../workflow/ownership.ts'
import { APPROVED_END_ID } from '../../workflow/progress.ts'
import { studioKey } from '../workspace.ts'
import { compile, type Draft } from './application.ts'
import { fork } from './fork.ts'

export function validate(id: string, source: Draft, roles: string[], actor: string[]) {
  const key = studioKey(id)
  const { xml, groups } = compile(source, key)
  if (!manages(actor, source.graph.process.managers)) throw new HttpError(403, 'Bạn phải thuộc nhóm quản lý đã chọn.')
  if (groups.some((group) => !roles.includes(group))) throw new HttpError(400, 'Có nhóm chưa được liên kết với tổ chức.')
  if (!source.payment?.child) return { key, xml, groups, artifact: pinDecisions(xml, []).bpmn }
  // The parent is a fixed template. The leaf still passes the ordinary graph and package validators.
  // Never take BPMN, a called key or an expression from the client.
  const childKey = key.replace('pfapp-', 'pfsub-')
  const child = extractChild(source.graph, { id:'nhom1',name:'Ghi danh',nodes:['payment','placement'],auto:false,collapsed:true },
    source.version,['title','phone','fee'],['lop','soBuoi'])
  const leaf = pinDecisions(compile(source,childKey).xml,[]).bpmn
  const mappings = [...child.inputs.map(f=>f.id),'initiator'].map(id => `<flowable:in source="${id}" target="${id}"/>`)
    .concat(child.outputs.map(id => `<flowable:out source="${id}" target="${id}"/>`)).join('')
  const parent = `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" targetNamespace="PlacetFlow">
<process id="${key}" name="${esc(source.graph.process.name)}" isExecutable="true" flowable:candidateStarterGroups="${esc(source.graph.process.starters!.join(','))}">
    <dataObject id="quanLyNhom" name="quanLyNhom" itemSubjectRef="xsd:string"><extensionElements><flowable:value>${esc(source.graph.process.managers.join(','))}</flowable:value></extensionElements></dataObject>
${fork(source.reviewers)}
<callActivity id="handleEnrollment" calledElement="${childKey}" flowable:sameDeployment="true" flowable:inheritVariables="false"><extensionElements>${mappings}</extensionElements></callActivity>
<sequenceFlow id="f2" sourceRef="handleEnrollment" targetRef="${APPROVED_END_ID}"/><endEvent id="${APPROVED_END_ID}"/>
</process></definitions>`
  return { key, xml, groups, artifact: JSON.stringify({[key]:parent,[childKey]:leaf}) }
}

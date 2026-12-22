// SPDX-License-Identifier: Apache-2.0
import { esc } from '../../builder/build.ts'
import { REJECTED_END_ID } from '../../workflow/progress.ts'
import { checks, resultKey, checkName } from './parallel.ts'

// Emit only this closed two-branch template. No user expressions or arbitrary BPMN.
export function fork(reviewers?: [string,string]) {
  if (!reviewers) return '<startEvent id="start"/><sequenceFlow id="f1" sourceRef="start" targetRef="handleEnrollment"/>'
  const policy = Object.fromEntries(checks.map(step => [step,{read:['title'],write:[resultKey(step)]}]))
  const branches = checks.map((step,i) => `
    <sequenceFlow id="in${i}" sourceRef="split" targetRef="${step}"/>
    <userTask id="${step}" name="${checkName(step)}" flowable:candidateGroups="${esc(reviewers[i])}">
      <extensionElements><flowable:formProperty id="${resultKey(step)}" name="Kết quả" type="enum" required="true">
        <flowable:value id="yes" name="Đồng ý"/><flowable:value id="no" name="Từ chối"/>
      </flowable:formProperty></extensionElements>
    </userTask>
    <sequenceFlow id="out${i}" sourceRef="${step}" targetRef="join"/> `).join('')
  return `<dataObject id="taskFields" name="taskFields" itemSubjectRef="xsd:string"><extensionElements><flowable:value>${esc(JSON.stringify(policy))}</flowable:value></extensionElements></dataObject>
    <startEvent id="start"><extensionElements><flowable:formProperty id="title" name="Học viên" type="string"/></extensionElements></startEvent>
    <sequenceFlow id="toSplit" sourceRef="start" targetRef="split"/>
    <parallelGateway id="split"/>${branches}
    <parallelGateway id="join"/>
    <sequenceFlow id="both" sourceRef="join" targetRef="outcome"/>
    <exclusiveGateway id="outcome" default="declined"/>
    <sequenceFlow id="accepted" sourceRef="outcome" targetRef="handleEnrollment">
      <conditionExpression xsi:type="tFormalExpression"><![CDATA[\${reviewOneResult == 'yes' && reviewTwoResult == 'yes'}]]></conditionExpression>
    </sequenceFlow>
    <sequenceFlow id="declined" sourceRef="outcome" targetRef="${REJECTED_END_ID}"/>
    <endEvent id="${REJECTED_END_ID}"/>`
}

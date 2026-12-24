// SPDX-License-Identifier: Apache-2.0
// approved-way.ts follows one path and trusts that `decision` is the answer of the last approval on it. This is what makes that
// true for an uploaded file: a list of the only shapes that keep a case on one path and leave the answer to approvers. Anything not
// listed is refused, so a shape nobody thought of is refused too. The canvas writes nothing else.
import { NS, all, byTag, formRights, isReview } from './bpmn.ts'

const NODES = new Set(['startEvent', 'endEvent', 'userTask', 'serviceTask', 'exclusiveGateway', 'boundaryEvent'])
// Only `decision` is compared as text for certain: a number equals both '5' and '05', so two tests on another field may both hold.
const ANSWER = /^\$\{\s*decision\s*==\s*'([^']*)'\s*\}$/
const RIGHTS = new Set(['', 'true', 'false'])

const nameOf = (el: Element): string => `"${el.getAttribute('name') || el.getAttribute('id')}"`
const parts = (doc: Document): { nodes: Element[]; flowsFrom: (el: Element) => Element[] } => {
  const flows = byTag(doc, NS.bpmn, 'sequenceFlow')
  return { nodes: byTag(doc, NS.bpmn, '*').filter((e) => NODES.has(e.localName)), flowsFrom: (el) => flows.filter((f) => f.getAttribute('sourceRef') === el.getAttribute('id')) }
}

// The engine takes the default way of any step when no condition holds, whatever the condition on that way says.
export function defaultProblems(doc: Document): string[] {
  const { flowsFrom } = parts(doc)
  return byTag(doc, NS.bpmn, '*').filter((e) => e.getAttribute('default')
    && !(e.localName === 'exclusiveGateway' && flowsFrom(e).some((f) => f.getAttribute('id') === e.getAttribute('default'))))
    .map((e) => `Bước ${nameOf(e)} có đường mặc định không hợp lệ: chỉ bước chia trường hợp được có đường mặc định, và phải là đường ra của chính nó`)
}

// Where a case may go on two ways at once.
const splitProblems = (e: Element, out: Element[]): string[] => {
  const problems: string[] = []
  if (e.localName !== 'exclusiveGateway' && out.length > 1) {
    const answers = out.map((f) => ANSWER.exec(byTag(f, NS.bpmn, 'conditionExpression')[0]?.textContent!.trim() ?? '')?.[1])
    if (answers.includes(undefined) || new Set(answers).size !== answers.length) problems.push(`Bước ${nameOf(e)} có nhiều đường ra có thể đi cùng lúc: hãy nối tới một bước chia trường hợp rồi mới chia đường`)
  }
  if (e.localName === 'boundaryEvent' && !['', 'true'].includes(e.getAttribute('cancelActivity') ?? '')) problems.push(`Hẹn giờ ${nameOf(e)} không dừng bước đang chờ nên quy trình đi hai đường cùng lúc: hãy bỏ cancelActivity="false"`)
  return problems
}
// The steps where that happens; for a reminder, the timer that starts the second way.
export function splitsAt(doc: Document): Set<string> {
  const { nodes, flowsFrom } = parts(doc)
  return new Set(nodes.filter((e) => splitProblems(e, flowsFrom(e)).length > 0).map((e) => e.getAttribute('id') as string))
}

export function pathProblems(doc: Document): string[] {
  const { nodes, flowsFrom } = parts(doc)
  const problems: string[] = []
  const process = byTag(doc, NS.bpmn, 'process')[0]
  if (nodes.filter((e) => e.localName === 'startEvent').length !== 1) problems.push('Quy trình có ghi dữ liệu hoặc cấp văn bản cần đúng một điểm bắt đầu')
  for (const e of [...nodes, ...byTag(doc, NS.bpmn, 'sequenceFlow')]) if (e.parentNode !== process) problems.push(`Bước ${nameOf(e)} phải đặt trực tiếp trong quy trình`)
  for (const f of byTag(doc, NS.bpmn, 'sequenceFlow')) {
    const conditions = byTag(f, NS.bpmn, 'conditionExpression')
    if (conditions.length > 1 || conditions.some((c) => c.parentNode !== f)) problems.push(`Đường ${nameOf(f)} chỉ được có một điều kiện`)
  }
  for (const e of nodes) {
    problems.push(...splitProblems(e, flowsFrom(e)))
    if (e.localName === 'boundaryEvent') {
      if (all(e.childNodes).filter((c) => c.nodeType === 1 && (c as Element).localName.endsWith('EventDefinition')).length !== 1) problems.push(`Hẹn giờ ${nameOf(e)} cần đúng một thời hạn`)
    }
    if (e.localName !== 'userTask') continue
    const fields = byTag(e, NS.flowable, 'formProperty'), decisions = fields.filter((p) => p.getAttribute('id') === 'decision'), review = isReview(formRights(e))
    // The engine reads any other word as false or true by rules of its own.
    if (fields.some((p) => ['writable', 'readable', 'required'].some((a) => !RIGHTS.has(p.getAttribute(a) ?? '')))) problems.push(`Biểu mẫu của bước ${nameOf(e)}: writable, readable và required chỉ nhận true hoặc false`)
    // Left empty, or typed freely, it would leave the answer of the step before or one no way out was drawn for.
    if (decisions.length > 1 || (review && !(decisions[0]!.getAttribute('type') === 'enum' && decisions[0]!.getAttribute('required') === 'true' && byTag(decisions[0]!, NS.flowable, 'value').length))) {
      problems.push(`Bước duyệt ${nameOf(e)} cần đúng một mục quyết định, bắt buộc, chọn từ danh sách`)
    }
    // The app never offers it, but the engine takes a value for it: an answer nobody was asked for.
    if (decisions.some((p) => p.getAttribute('readable') === 'false' && p.getAttribute('writable') !== 'false')) problems.push(`Bước ${nameOf(e)} có mục quyết định bị ẩn: hãy cho hiện mục này, hoặc đặt chỉ đọc bằng writable="false"`)
    if (!review && fields.some((p) => ['comment', 'exceptionNote'].includes(p.getAttribute('id')!) && p.getAttribute('writable') !== 'false')) problems.push(`Bước ${nameOf(e)} không có quyết định để chọn nên không được ghi ý kiến hoặc lý do ngoại lệ`)
  }
  return problems
}

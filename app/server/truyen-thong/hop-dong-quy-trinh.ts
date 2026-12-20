// SPDX-License-Identifier: Apache-2.0
import { parseXml, byTag, NS } from '../workflow/bpmn.ts'

const BIEN_VAO = [
  'title',
  'hoTenKhach',
  'sdt',
  'sanPham',
  'chiNhanh',
  'nhuCau',
  'nguonKenh',
  'senderId',
  'lyDoCanNguoi',
  'baiId',
] as const

const REVIEW_FIELDS = new Set(['decision', 'comment', 'exceptionNote'])

export function kiemHopDong(bpmnXml: string): { ok: boolean; loi: string[]; buocTiepKhach: string[] } {
  const loi: string[] = []
  let doc: Document
  try {
    doc = parseXml(bpmnXml)
  } catch (e) {
    return { ok: false, loi: [`XML không hợp lệ: ${(e as Error).message}`], buocTiepKhach: [] }
  }

  // Check startEvent formProperty
  const startEvents = byTag(doc, NS.bpmn, 'startEvent')
  const startFormProps = startEvents.flatMap((se) => byTag(se, NS.flowable, 'formProperty'))
  const formPropMap = new Map<string, Element>()
  for (const p of startFormProps) {
    const id = p.getAttribute('id')
    if (id) formPropMap.set(id, p)
  }

  for (const b of BIEN_VAO) {
    const prop = formPropMap.get(b)
    if (!prop) {
      loi.push(`Thiếu biến vào "${b}"`)
    } else if (b === 'sdt') {
      if (prop.getAttribute('required') === 'true') {
        loi.push('"sdt" không được bắt buộc')
      }
    }
  }

  // Check userTasks: standard PlacetFlow approval form (decision {duyet, tu-choi} + comment string + optional exceptionNote, no extra fields)
  const userTasks = byTag(doc, NS.bpmn, 'userTask')
  const buocTiepKhach: string[] = []

  for (const t of userTasks) {
    const taskId = t.getAttribute('id') || 'unknown'
    const props = byTag(t, NS.flowable, 'formProperty')
    const decisionProp = props.find((p) => p.getAttribute('id') === 'decision')

    if (!decisionProp) continue
    buocTiepKhach.push(taskId)

    // Check decision values: strictly {duyet, tu-choi}
    const values = byTag(decisionProp, NS.flowable, 'value')
    const valueIds = new Set(values.map((v) => v.getAttribute('id')).filter(Boolean))

    for (const vId of valueIds) {
      if (vId !== 'duyet' && vId !== 'tu-choi') {
        loi.push(`Bước ${taskId}: decision chỉ nhận duyet, tu-choi (gặp ${vId})`)
      }
    }
    if (!valueIds.has('duyet')) {
      loi.push(`Bước ${taskId}: decision thiếu giá trị duyet`)
    }
    if (!valueIds.has('tu-choi')) {
      loi.push(`Bước ${taskId}: decision thiếu giá trị tu-choi`)
    }

    // Check comment: required string formProperty (optional to fill)
    const commentProp = props.find((p) => p.getAttribute('id') === 'comment')
    if (!commentProp) {
      loi.push(`Bước ${taskId}: thiếu trường comment`)
    } else {
      const commentType = commentProp.getAttribute('type') || 'string'
      if (commentType !== 'string') {
        loi.push(`Bước ${taskId}: trường comment phải có kiểu string (gặp ${commentType})`)
      }
      if (commentProp.getAttribute('required') === 'true') {
        loi.push(`Bước ${taskId}: trường comment không được bắt buộc`)
      }
    }

    // Check no extra unknown fields (and no duplicate review field ids) so the Canvas stays editable
    const seen = new Set<string>()
    for (const p of props) {
      const pId = p.getAttribute('id') || ''
      if (!REVIEW_FIELDS.has(pId)) {
        loi.push(`Bước ${taskId}: không được có trường ngoài chuẩn "${pId}" (chỉ nhận decision, comment, exceptionNote)`)
      } else if (seen.has(pId)) {
        loi.push(`Bước ${taskId}: trường "${pId}" bị trùng`)
      } else {
        seen.add(pId)
      }
    }
  }

  if (buocTiepKhach.length === 0) {
    loi.push('Không có bước tiếp khách (userTask có trường decision)')
  }

  return {
    ok: loi.length === 0,
    loi,
    buocTiepKhach,
  }
}

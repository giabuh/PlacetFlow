import { parseXml, all, byTag } from '../workflow/bpmn.ts'
import { NS } from '../workflow/bpmn.ts'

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
  'baiId'
] as const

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
  if (startEvents.length !== 1) {
    loi.push('Quy trình phải có đúng một startEvent')
  } else {
    const startFormProps = byTag(startEvents[0], NS.flowable, 'formProperty')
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
  }

  // Check userTasks and decision / chamSoc
  const userTasks = byTag(doc, NS.bpmn, 'userTask')
  const buocTiepKhach: string[] = []

  for (const t of userTasks) {
    const taskId = t.getAttribute('id') || 'unknown'
    const props = byTag(t, NS.flowable, 'formProperty')
    const decisionProp = props.find((p) => p.getAttribute('id') === 'decision')

    if (decisionProp) {
      buocTiepKhach.push(taskId)
      // Check decision values
      const values = byTag(decisionProp, NS.flowable, 'value')
      const valueIds = values.map((v) => v.getAttribute('id'))
      for (const vId of valueIds) {
        if (vId !== 'duyet' && vId !== 'tu-choi') {
          loi.push(`Bước ${taskId}: decision chỉ nhận duyet, tu-choi (gặp ${vId})`)
        }
      }

      // Check chamSoc
      const chamSocProp = props.find((p) => p.getAttribute('id') === 'chamSoc')
      if (!chamSocProp) {
        loi.push(`Bước ${taskId}: thiếu trường chamSoc`)
      } else {
        const csValues = byTag(chamSocProp, NS.flowable, 'value')
        const csValueIds = csValues.map((v) => v.getAttribute('id'))
        for (const vId of csValueIds) {
          if (vId !== 'co' && vId !== 'khong') {
            loi.push(`Bước ${taskId}: chamSoc chỉ nhận co, khong (gặp ${vId})`)
          }
        }
      }
    }
  }

  if (buocTiepKhach.length === 0) {
    loi.push('Không có bước tiếp khách (userTask có trường decision)')
  }

  return {
    ok: loi.length === 0,
    loi,
    buocTiepKhach
  }
}

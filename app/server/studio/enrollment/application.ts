// SPDX-License-Identifier: Apache-2.0
import type { CanvasField, CanvasGraph } from '../../canvas/types.ts'
import { checkGraphShape } from '../../canvas/shape.ts'
import { graphToPackage } from '../../canvas/write.ts'
import { APPROVED_END_ID } from '../../workflow/progress.ts'
import { validatePackage } from '../../workflow/validate.ts'
import { HttpError } from '../../errors.ts'
import { cashier, insertPayment } from './payment.ts'
import { validPayment, type PaymentPage, example, fieldTypes, fields, intakeFields, placementContext, manifestProblem, pageProblem, requirementsFor, STEP, type Manifest, type StepPage } from './manifest.ts'

export type Draft = {
  reviewers?: [string,string]
  payment?: PaymentPage
  graph: CanvasGraph
  page: StepPage
  connection: 'local' | null
  slug: string
  version: string
}
export type Saved = { id: string; revision: number; source: Draft; active: number | null }

export function imported(input: unknown): Draft {
  const problem = manifestProblem(input)
  if (problem) throw new HttpError(400, problem)
  const m = input as Manifest
  const node = (id: string, name: string, x: number) =>
    ({ id, name, position: { x, y: 80 }, size: { w: 240, h: 96 }, doc: '', parts: {}, timer: null })
  const field = (id: keyof Manifest['labels']): CanvasField =>
    ({ id, name: m.labels[id], type: fieldTypes[id], required: true })
  const draft: Draft = {
    page: m.page, connection: null, slug: m.id, version: m.version,
    graph: {
      format: 'placetflow-canvas/1',
      process: { key: 'ghi-danh', keySource: 'imported', name: m.workflow.label, description: '', department: '', managers: [], starters: null, licence: null, doc: '' },
      layout: 'di', viewOnly: null, lookups: [], tables: [], screening: null, document: null,
      nodes: [
        { ...node('start', 'Ghi danh', 0), kind: 'start', props: { fields: intakeFields.map(field) } },
        { ...node(STEP, m.workflow.labelStep, 320), kind: 'staff', props: { groups: null, groupFrom: null, fields: fields.map(field) } },
        { ...node(APPROVED_END_ID, 'Đã xếp lớp', 640), kind: 'end', props: { outcome: 'approved' } },
      ],
      edges: [{ id: 'f1', source: 'start', port: 'out', target: STEP, label: '' },
        { id: 'f2', source: STEP, port: 'out', target: APPROVED_END_ID, label: '' }],
      notes: [], groups: [], imports: null, dropped: [],
    },
  }
  if (m.payment) {
    insertPayment(draft.graph)
    draft.payment = m.payment
    if (m.payment.parallel) draft.reviewers = ['','']
  }
  return draft
}

export function readDraft(input: unknown): Draft {
  const draft = input as Draft
  const shape = checkGraphShape(draft?.graph)
  if (!shape.ok) throw new HttpError(400, shape.findings[0]?.message ?? 'Các bước còn chỗ chưa đúng, hãy mở mục Các bước để sửa.')
  const problem = pageProblem(draft.page)
  if (problem) throw new HttpError(400, problem)
  const { graph, page, slug, version, connection } = draft
  if (typeof slug !== 'string' || slug.length > 40 || typeof version !== 'string' || version.length > 24) throw new HttpError(400, 'Kiểm tra mã và phiên bản gói.')
  if (connection !== null && connection !== 'local') throw new HttpError(400, 'Kết nối không hợp lệ.')
  const draftData: Draft = { graph, page, slug, version, connection }
  if (Object.hasOwn(draft, 'payment')) {
    if (!validPayment(draft.payment)) throw new HttpError(400, 'Kiểm tra trang thu học phí.')
    draftData.payment = draft.payment
  }
  if (draftData.payment?.parallel) {
    if (!Array.isArray(draft.reviewers) || draft.reviewers.length !== 2 || !draft.reviewers.every(g => typeof g === 'string' && g.length <= 100))
      throw new HttpError(400,'Chọn hai nhóm xét duyệt.')
    draftData.reviewers = draft.reviewers
  } else if (draft.reviewers !== undefined) throw new HttpError(400,'Gỡ liên kết hai nhóm xét duyệt trước khi lưu.')
  return draftData
}

// Reject unsupported changes instead of silently exporting a different process.
export function portable(draft: Draft): Manifest {
  const { graph: g, page } = readDraft(draft)
  const base = imported(example()).graph
  if (draft.payment) insertPayment(base)
  const invalid = () => new HttpError(400, 'Mẫu ghi danh cần đúng các bước ghi danh, thu học phí (nếu bật), xếp lớp, kết thúc và các trường gốc.')
  if (g.nodes.length !== base.nodes.length || g.edges.length !== base.edges.length || g.viewOnly || g.imports || g.document || g.screening ||
      g.tables.length || g.lookups.length || g.process.congKhai || g.process.luuTru ||
      !base.edges.every((e) => g.edges.some((edge) => edge.source === e.source && edge.target === e.target && edge.port === e.port))) throw invalid()
  const m = example()
  if (draft.payment) m.payment = draft.payment
  m.id = draft.slug
  m.version = draft.version
  m.workflow.label = g.process.name
  m.page = page
  m.requirements = requirementsFor(page,m.payment)
  for (const expected of base.nodes) {
    const n = g.nodes.find((item) => item.id === expected.id)
    if (!n || n.kind !== expected.kind || n.timer) throw invalid()
    if (n.kind === 'end' && n.props.outcome !== 'approved') throw invalid()
    if (n.kind === 'staff') {
      if (n.props.groupFrom || n.props.dispatch) throw invalid()
      if (n.id === STEP) m.workflow.labelStep = n.name
      else if (n.name !== expected.name) throw invalid()
    }
    if ((n.kind === 'staff' || n.kind === 'start') && (expected.kind === 'staff' || expected.kind === 'start')) {
      if (n.props.fields.length !== expected.props.fields.length) throw invalid()
      for (const f of expected.props.fields) {
        const actual = n.props.fields.find((item) => item.id === f.id)
        if (!actual || actual.type !== f.type || !actual.required || actual.personal || actual.meaning || actual.hint) throw invalid()
        if (n.id === 'payment') {
          if (actual.name !== f.name) throw invalid()
          continue
        }
        m.labels[f.id as keyof Manifest['labels']] = actual.name
      }
    }
  }
  const problem = manifestProblem(m)
  if (problem) throw new HttpError(400, problem)
  return m
}

export function compile(draft: Draft, key: string) {
  const manifest = portable(draft)
  const g = structuredClone(draft.graph)
  const placement = g.nodes.find(n => n.id === STEP)
  const groups = placement?.kind === 'staff' ? placement.props.groups : null
  const accounting = cashier(g)?.props.groups ?? []
  if (manifest.payment && accounting.length !== 1) throw new HttpError(400, 'Chọn một nhóm thu học phí.')
  if (manifest.payment?.parallel && (!draft.reviewers?.every(Boolean) || draft.reviewers[0] === draft.reviewers[1]))
    throw new HttpError(400,'Chọn hai nhóm xét duyệt khác nhau.')
  if (!draft.connection || !groups?.length || !g.process.starters?.length || !g.process.managers.length)
    throw new HttpError(400, 'Chọn sổ nội bộ và các nhóm quản lý, ghi danh, xếp lớp.')
  if ([groups, g.process.starters, g.process.managers].some((ids) => ids.length !== 1))
    throw new HttpError(400, 'Chọn một nhóm cho mỗi vai trò.')
  g.process.key = key
  g.process.keySource = 'deployed'
  const policy = { [STEP]: { read: [...placementContext], write: manifest.page.order },
    ...(manifest.payment && { payment: { read: ['title', 'fee'], write: ['receipt'] } }) }
  const output = graphToPackage(g, { sources: {} }, policy)
  validatePackage({ bpmn: output.bpmn, dmns: [] }, {})
  return { manifest, xml: output.bpmn, groups: [...g.process.managers, ...g.process.starters, ...groups, ...accounting, ...(draft.reviewers ?? [])] }
}

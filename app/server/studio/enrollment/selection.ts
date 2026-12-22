// SPDX-License-Identifier: Apache-2.0
import { HttpError } from '../../errors.ts'
import type { Draft } from './application.ts'
import { cashier } from './payment.ts'
import { STEP } from './manifest.ts'
import type { Scope } from '../generic.ts'

export type History = {
  active: number | null
  revision: number
  pending: { token: string; scope: Scope } | null
  releases: ReturnType<typeof describeRelease>[]
}

export function describeRelease({ revision, scope, source }: { revision: number; scope: Scope; source: Draft }) {
  const { page, graph } = source
  const step = graph.nodes.find((n) => n.id === STEP)
  const mobile = (page.mobileOrder ?? page.order).map((id) =>
    page.captions?.[id] || (step?.kind === 'staff' && step.props.fields.find((f) => f.id === id)?.name) || id)
  return { revision, scope, heading: page.heading, button: page.button, groups: audience(graph), ...(source.reviewers && { reviewers: source.reviewers }), mobile }
}

export function selection(input: unknown, active: Draft | null, scope: unknown = 'all'): { source: Draft; scope: Scope } {
  const draft = input as Draft
  if (scope === 'auto') {
    // The administrator still confirms the explicit scope returned by impact.
    const page = draft?.page
    const mobileChanged = JSON.stringify(page?.mobileOrder) !== JSON.stringify(active?.page.mobileOrder)
    const changed = active && page && (page.context !== active.page.context || page.heading !== active.page.heading
      || JSON.stringify(page.layout) !== JSON.stringify(active.page.layout)
      || page.afterSubmit !== active.page.afterSubmit || page.button !== active.page.button || page.action !== active.page.action || JSON.stringify(page.order) !== JSON.stringify(active.page.order)
      || page.captions?.lop !== active.page.captions?.lop || page.captions?.soBuoi !== active.page.captions?.soBuoi)
    scope = !active ? 'all' : changed ? 'page' : mobileChanged ? 'mobile' : 'all'
  }
  if (scope === 'all') return { source: draft, scope }
  if (!active || !draft?.page) throw new HttpError(400, 'Cần xuất bản ứng dụng trước khi cập nhật riêng trang.')
  if (scope === 'page') return { source: { ...active, page: draft.page }, scope }
  if (scope !== 'mobile') throw new HttpError(400, 'Chọn lại phạm vi xuất bản.')
  const page = { ...active.page }
  if (Object.hasOwn(draft.page, 'mobileOrder')) page.mobileOrder = draft.page.mobileOrder
  else delete page.mobileOrder
  return { source: { ...active, page }, scope }
}

export function audience(graph: Draft['graph']) {
  const step = graph.nodes.find((n) => n.id === STEP)
  return {
    ...(cashier(graph) && { accounting: cashier(graph)?.props.groups?.[0] ?? '' }),
    management: graph.process.managers[0] ?? '',
    intake: graph.process.starters?.[0] ?? '',
    placement: step?.kind === 'staff' ? step.props.groups?.[0] ?? '' : '',
  }
}

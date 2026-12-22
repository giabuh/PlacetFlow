// SPDX-License-Identifier: Apache-2.0
import type { CanvasGraph, StaffNode } from '../../canvas/types.ts'
import { ACTION, STEP } from './manifest.ts'

export const paymentPage = () => ({
  step: 'payment', action: ACTION, before: STEP, heading: 'Xác nhận học phí', button: 'Ghi nhận đã thu',
} as const)
export const cashier = (g: CanvasGraph) => g.nodes.find((n): n is StaffNode => n.kind === 'staff' && n.id === 'payment')

// Only splice the standard intake edge. Never rewrite unrelated connections on a custom canvas.
export function insertPayment(g: CanvasGraph) {
  const from = g.nodes.find(n => n.id === 'start')
  const to = g.nodes.find(n => n.id === STEP)
  const edge = g.edges.find(e => e.source === 'start' && e.target === STEP && e.port === 'out')
  if (!from || !to || !edge || g.nodes.some(n => n.id === 'payment') || g.edges.some(e => e.id === 'paymentOut')) return false
  const dx = Math.max(0, from.position.x + 640 - to.position.x)
  for (const n of g.nodes) if (n.id !== 'start') n.position.x += dx
  g.nodes.push({ kind: 'staff', id: 'payment', name: 'Thu học phí',
    position: { x: from.position.x + 320, y: from.position.y }, size: { w: 240, h: 96 },
    doc: '', parts: {}, timer: null, props: { groups: null, groupFrom: null,
      fields: [{ id: 'receipt', name: 'Số phiếu thu', type: 'string', required: true }] } })
  edge.target = 'payment'
  g.edges.push({ id: 'paymentOut', source: 'payment', port: 'out', target: STEP, label: '' })
  return true
}

export function removePayment(g: CanvasGraph) {
  const incoming = g.edges.filter(e => e.target === 'payment')
  const outgoing = g.edges.filter(e => e.source === 'payment')
  if (!cashier(g) || incoming.length !== 1 || incoming[0].source !== 'start' || outgoing.length !== 1 || outgoing[0].target !== STEP) return false
  incoming[0].target = STEP
  g.edges = g.edges.filter(e => e !== outgoing[0])
  g.nodes = g.nodes.filter(n => n.id !== 'payment')
  for (const group of g.groups ?? []) group.nodes = group.nodes.filter(id => id !== 'payment')
  return true
}

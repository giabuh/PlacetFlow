// SPDX-License-Identifier: Apache-2.0
// Shared block geometry: body size, port positions and the label space layout must reserve.
import { portsOf } from './contract.ts'
import type { CanvasNode, CanvasPoint, CanvasSize } from './types.ts'

export const PORT_STEP = 30
export const LABEL_H = 54
export const CHAR_W = 7.4
export const COPY_D = 36 // outcome copy circle diameter
export const COPY_GAP = 48 // room for a lower port's lane column and the copy's own drop column before the circle

export function bodySize(node: CanvasNode): CanvasSize {
  if (node.kind === 'start') return { w: 88, h: 88 }
  if (node.kind === 'end') return { w: 64, h: 64 }
  return { w: 96, h: Math.max(96, (portsOf(node).length - 1) * PORT_STEP + 44) }
}

export function portOffset(node: CanvasNode, port: string): CanvasPoint {
  const { w, h } = bodySize(node)
  if (port === 'in') return { x: 0, y: h / 2 }
  const ports = portsOf(node)
  return { x: w, y: h / 2 + (ports.indexOf(port) - (ports.length - 1) / 2) * PORT_STEP }
}

export function portLabelReserve(node: CanvasNode, labels?: Record<string, string | undefined> | null): number {
  const longest = Math.max(0, ...Object.values(labels ?? {}).map((s) => (s ?? '').length))
  return longest ? Math.round(20 + CHAR_W * longest) : 0
}

export function layoutBox(node: CanvasNode, labels?: Record<string, string | undefined> | null, extraW = 0): CanvasSize {
  const b = bodySize(node)
  return { w: b.w + portLabelReserve(node, labels) + extraW, h: b.h + LABEL_H }
}

// An expanded group's frame (spec 2026-11-11 nhom-khoi §1.3): header band, padding round the members, gap between them.
export const FRAME_HEAD = 48
export const FRAME_PAD = 16
export const FRAME_GAP = 56

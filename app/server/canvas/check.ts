// SPDX-License-Identifier: Apache-2.0
// The graph checks (spec §6): the shape gate, then structure, data and flow rules, in one answer.
import { MAX_FILE } from '../workflow/validate.ts'
import { structureFindings } from './structure.ts'
import { ruleFindings } from './rules.ts'
import { flowFindings, dataMapOf } from './flow.ts'
import { withFix } from './fixes.ts'
import type { CanvasCheckCtx, CanvasDataMap, CanvasFinding, CanvasGraph } from './types.ts'
export { checkGraphShape } from './shape.ts'

const viewOnly = (): CanvasFinding => ({ severity: 'error', code: 'view-only', message: 'Quy trình này chỉ xem được, không sửa trên khung vẽ được' })

export const checkGraph = (graph: CanvasGraph, ctx: CanvasCheckCtx): { findings: CanvasFinding[]; dataMap: CanvasDataMap } => (graph.viewOnly != null
  ? { findings: [viewOnly()], dataMap: {} }
  : {
    findings: [...structureFindings(graph, ctx), ...ruleFindings(graph, ctx), ...flowFindings(graph, ctx)].map((f) => withFix(f, graph, ctx)),
    dataMap: dataMapOf(graph, ctx),
  })

export const checkFiles = (files: { name: string; xml: string }[]): CanvasFinding[] => files.filter((f) => Buffer.byteLength(f.xml) > MAX_FILE)
  .map((f) => ({ severity: 'error', code: 'file-size', message: `Tệp ${f.name} vượt quá 256 KB` }))

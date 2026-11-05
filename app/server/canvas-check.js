// SPDX-License-Identifier: Apache-2.0
// The graph checks (spec §6): the shape gate, then structure, data and flow rules, in one answer.
import { MAX_FILE } from './validate.js'
import { structureFindings } from './canvas-structure.js'
import { ruleFindings } from './canvas-rules.js'
import { flowFindings, dataMapOf } from './canvas-flow.js'
import { withFix } from './canvas-fixes.js'
export { checkGraphShape } from './canvas-shape.js'

const viewOnly = () => ({ severity: 'error', code: 'view-only', message: 'Quy trình này chỉ xem được, không sửa trên khung vẽ được' })

export const checkGraph = (graph, ctx) => (graph.viewOnly != null
  ? { findings: [viewOnly()], dataMap: {} }
  : {
    findings: [...structureFindings(graph, ctx), ...ruleFindings(graph, ctx), ...flowFindings(graph, ctx)].map((f) => withFix(f, graph, ctx)),
    dataMap: dataMapOf(graph, ctx),
  })

export const checkFiles = (files) => files.filter((f) => Buffer.byteLength(f.xml) > MAX_FILE)
  .map((f) => ({ severity: 'error', code: 'file-size', message: `Tệp ${f.name} vượt quá 256 KB` }))

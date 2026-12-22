// SPDX-License-Identifier: Apache-2.0
// A leaf snapshot contains no engine IDs, assignments, timers, notes, code or nested calls.
import type { CanvasField, CanvasGraph, CanvasGroup, StaffNode } from './types.ts'

type Port = { id:string; name:string; type:'string'|'long'; required:boolean }
export type Child = {
  format:'placetflow-child/1'
  name:string
  version:string
  inputs:Port[]
  outputs:string[]
  steps:{name:string;fields:Port[]}[]
}

const invalid = (message:string):never => { throw new Error(message) }
function port(f:CanvasField):Port {
  if (!f || !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(f.id) || ['prototype','constructor'].includes(f.id) ||
      f.personal || f.hint || f.meaning || !f.name?.trim() || (f.type !== 'string' && f.type !== 'long'))
    return invalid('Chỉ dùng trường văn bản hoặc số nguyên thông thường.')
  return {id:f.id,name:f.name,type:f.type,required:f.required}
}

export function extractChild(graph: CanvasGraph, group:CanvasGroup, version:string, inputs:string[], outputs:string[]):Child {
  if (!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(version)) return invalid('Nhập phiên bản dạng 1.0.0.')
  const ids = new Set(group.nodes)
  if (group.auto || ids.size < 2 || ids.size !== group.nodes.length || ids.size > 20 || !group.name.trim())
    return invalid('Chọn một nhóm gồm 2 đến 20 bước nhập liệu.')
  const incoming = graph.edges.filter(e => !ids.has(e.source) && ids.has(e.target))
  const outgoing = graph.edges.filter(e => ids.has(e.source) && !ids.has(e.target))
  if (incoming.length !== 1 || outgoing.length !== 1) return invalid('Nhóm cần đúng một đường vào và một đường ra.')
  const steps:Child['steps'] = []
  const seen = new Set<string>()
  let current = incoming[0].target
  while (ids.has(current)) {
    const n = graph.nodes.find(item => item.id === current)
    const edges = graph.edges.filter(e => e.source === current)
    if (seen.has(current) || edges.length !== 1 || edges[0].port !== 'out') return invalid('Nhóm không được có vòng lặp hoặc nhánh phụ.')
    if (n?.kind !== 'staff' || n.timer || n.props.dispatch || n.props.groupFrom || !n.props.fields.length)
      return invalid('Chỉ tách các bước nhập liệu có trường dữ liệu, không có hẹn giờ hoặc phân công tự động.')
    // The snapshot has no place for a read rule, and a step without one sees everything.
    if (n.props.reads) return invalid('Bước “' + n.name + '” đang giới hạn mục được xem nên chưa tách ra dùng lại được.')
    seen.add(current)
    steps.push({name:n.name,fields:n.props.fields.map(port)})
    current = edges[0].target
  }
  if (seen.size !== ids.size) return invalid('Kiểm tra lại thứ tự kết nối các bước trong nhóm.')
  const start = graph.nodes.find(n => n.kind === 'start')
  const allowed = inputs.map(id => port(start?.props.fields.find(f => f.id === id) ?? invalid('Thiếu trường đầu vào.')))
  const fields = steps.flatMap(s => s.fields)
  const names = [...allowed,...fields].map(f => f.id)
  if (new Set(names).size !== names.length || new Set(outputs).size !== outputs.length || outputs.some(id => !fields.some(f => f.id === id)))
    return invalid('Kiểm tra trường bị trùng hoặc không thuộc nhóm.')
  return {format:'placetflow-child/1',name:group.name,version,inputs:allowed,outputs:[...outputs],steps}
}

// In-process preview and release tooling use the same allowlist. Never inherit the caller's variables.
export function transfer(child:Child, direction:'input'|'output', values:Record<string,unknown>) {
  const fields = direction === 'input' ? child.inputs : child.steps.flatMap(s => s.fields).filter(f => child.outputs.includes(f.id))
  return Object.fromEntries(fields.flatMap(f => {
    const value = Object.hasOwn(values,f.id) ? values[f.id] : undefined
    if (value === undefined && !f.required) return []
    if (f.type === 'long' ? !Number.isSafeInteger(value) : typeof value !== 'string' || (f.required && !value.trim()))
      return invalid('Kiểm tra kiểu dữ liệu của ' + f.name)
    return [[f.id,value]]
  }))
}

export function childBlocks(child:Child) {
  const nodes:StaffNode[] = child.steps.map((step,i) => ({
    id:'staff'+(i+1), name:step.name,kind:'staff',position:{x:i*200,y:0},size:{w:96,h:96},
    doc:'',timer:null,parts:{},props:{groups:null,groupFrom:null,fields:step.fields.map(f => ({...f}))},
  }))
  const edges = nodes.slice(1).map((n,i) => ({id:'f'+(i+1),source:nodes[i].id,port:'out',target:n.id,label:''}))
  const groups = [{ id:'nhom1',name:child.name+' · '+child.version,auto:false,collapsed:true,nodes:nodes.map(n=>n.id) }]
  return {v:1 as const,nodes,edges,groups,tables:[]}
}

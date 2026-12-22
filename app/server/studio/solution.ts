// SPDX-License-Identifier: Apache-2.0
import { RESERVED } from '../workflow/reserved.ts'
import { APPROVED_END_ID } from '../workflow/progress.ts'
import type { CanvasField, CanvasGraph, StaffNode } from '../canvas/types.ts'
import { isLabel } from './presentation.ts'
import { defaultWorkspace, isWorkspace, type Workspace } from './workspace.ts'

// Portable sequential forms. No role codes, local links, records or executable strings.
export const solutionFormat = 'placetflow-application/2'
type Input = Pick<CanvasField, 'id' | 'name' | 'required'> & { type: 'string' | 'long' }
type Stage = { name: string; fields: Input[] }
export type Solution = {
  format: typeof solutionFormat
  id: string
  version: string
  name: string
  start: Stage
  steps: Stage[]
  finish: string
  workspace: Workspace
}

function exact(v: unknown, keys: string): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v) &&
    Object.keys(v).sort().join(' ') === keys.split(' ').sort().join(' ')
}
// Format 2 has no slots, so a page that names a local group, register or process cannot travel in it.
const portable = (w: Workspace) => !w.workflows.length && !w.registers.length && !w.record &&
  w.pages.every(p => !p.audience.length && !/"(register|workflow)":/.test(JSON.stringify(p.blocks)))
export function isSolution(v: unknown): v is Solution {
  const used = new Set(['constructor','prototype','initiator','decision','comment','reason','giaoDien','quanLyNhom','moTa','phongBan'])
  const stage = (s: unknown) => exact(s,'name fields') && isLabel(s.name) &&
    Array.isArray(s.fields) && s.fields.length > 0 && s.fields.length <= 20 && s.fields.every((f: unknown) => {
      if (!exact(f,'id name type required') || !isLabel(f.name) || typeof f.id !== 'string' ||
          !/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(f.id) || RESERVED.test(f.id) || used.has(f.id)) return false
      used.add(f.id)
      return typeof f.required === 'boolean' && (f.type === 'string' || f.type === 'long')
    })
  return exact(v,'format id version name start steps finish workspace') && v.format === solutionFormat &&
    typeof v.id === 'string' && v.id.length <= 40 && /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(v.id) && !v.id.startsWith('pfapp-') &&
    typeof v.version === 'string' && /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(v.version) &&
    isLabel(v.name) && isLabel(v.finish) && stage(v.start) &&
    (v.start as Stage).fields.some(f => f.id === 'title' && f.type === 'string' && f.required) &&
    Array.isArray(v.steps) && v.steps.length > 0 && v.steps.length <= 12 && v.steps.every(stage) &&
    isWorkspace(v.workspace) && portable(v.workspace) &&
    [v.workspace.subject,v.workspace.create].every(s => !s || isLabel(s))
}

export function instantiate(value: unknown, manager: string, starter: string, assignees: string[]): CanvasGraph {
  if (!isSolution(value)) throw new Error('Kiểm tra cấu trúc gói ứng dụng và các trường dữ liệu.')
  if (assignees.length !== value.steps.length || ![manager, starter, ...assignees].every(g => /^[a-z0-9-]+$/.test(g)))
    throw new Error('Chọn nhóm quản lý, nhóm tạo hồ sơ và nhóm xử lý từng bước.')
  const m = structuredClone(value)
  const node = (id: string, name: string, i: number) => ({
    id, name, position: { x: 320*i, y: 80 }, size: { w: 240, h: 96 }, doc: '', parts: {}, timer: null,
  })
  const nodes: CanvasGraph['nodes'] = [
    { ...node('start',m.start.name,0), kind:'start', props: { fields:m.start.fields } },
    ...m.steps.map((s,i): StaffNode => ({ ...node('stage'+(i+1),s.name,i+1), kind:'staff',
      props: { groups:[assignees[i]], groupFrom:null, fields:s.fields } })),
    { ...node(APPROVED_END_ID,m.finish,m.steps.length+1), kind:'end', props: { outcome:'approved' } },
  ]
  return {
    format:'placetflow-canvas/1',
    process: { key:m.id, keySource:'imported', name:m.name, description:'', department:'', managers:[manager], starters:[starter],
      licence:null, doc:'', workspace:m.workspace },
    layout:'di', viewOnly:null, lookups:[], tables:[], screening:null, document:null, nodes,
    edges:nodes.slice(1).map((n,i) => ({ id:'f'+(i+1),source:nodes[i].id,port:'out',target:n.id,label:'' })),
    notes:[], groups:[], imports:null, dropped:[],
  }
}

// Refuse lossy conversions. The Canvas BPMN export handles richer workflows.
export function solutionFromGraph(g: CanvasGraph, id: string, version: string): Solution {
  const unsupported = () => new Error('Gói mẫu hỗ trợ luồng tuần tự với các bước nhập chữ và số. Dùng Xuất gói BPMN để giữ các tính năng khác.')
  const start = g.nodes.find(n => n.kind === 'start')
  if (!start || g.viewOnly || g.tables.length || g.lookups.length || g.document || g.screening ||
      g.process.congKhai || g.process.luuTru || g.edges.length !== g.nodes.length-1) throw unsupported()
  const stage = (name: string, fields: CanvasField[]) => ({ name, fields: fields.map(f => {
    if (Object.keys(f).some(k => !['name','id','type','required'].includes(k))) throw unsupported()
    return { id:f.id, name:f.name, type:f.type, required:f.required }
  }) })
  const seen = new Set([start.id])
  let key = start.id
  const steps = []
  let finish = ''
  while (true) {
    const edges = g.edges.filter(e => e.source === key)
    const next = g.nodes.find(n => n.id === edges[0]?.target)
    if (edges.length !== 1 || !next || seen.has(next.id) || next.timer) throw unsupported()
    seen.add(next.id)
    if (next.kind === 'end' && next.props.outcome === 'approved') { finish = next.name; break }
    if (next.kind !== 'staff' || next.props.groupFrom || next.props.dispatch || next.props.reads) throw unsupported()
    steps.push(stage(next.name,next.props.fields))
    key = next.id
  }
  const workspace = { ...(g.process.workspace ?? defaultWorkspace()), workflows:[], registers:[] }
  const m = { format:solutionFormat, id, version, name:g.process.name, start:stage(start.name,start.props.fields), steps, finish, workspace }
  if (seen.size !== g.nodes.length || !isSolution(m)) throw unsupported()
  return m
}

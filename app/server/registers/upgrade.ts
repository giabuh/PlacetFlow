// SPDX-License-Identifier: Apache-2.0
import { registerTemplate, type RegisterTemplate } from '../studio/resource.ts'
import { definition, fail, type Definition } from './model.ts'

type Snapshot = Pick<Definition,'name'|'fields'> & {template?:RegisterTemplate|null}
export type TemplateSnapshot = Snapshot
export type Choice = 'local'|'incoming'
export type Decision = Record<string,Choice>

function later(old:string,next:string) {
  const previous = old.split('.').map(Number)
  const delta = next.split('.').map((v,i)=>Number(v)-previous[i]).find(d => d!==0)
  return delta !== undefined && delta>0
}

// This first schema uses column position as its identity. Columns the owner added stand behind those of the template. Reject moves and structural
// changes so data, inspection references and lifecycle controls never drift silently.
export function compare(local:Snapshot, value:unknown) {
  const base = local.template
  let next:RegisterTemplate
  try { next = registerTemplate(value) }
  catch { return fail('Không đọc được bản cập nhật mẫu sổ.') }
  if (!base || base.id!==next.id || base.kind!==next.kind || !later(base.version,next.version))
    return fail('Chọn phiên bản mới hơn của cùng mẫu sổ.')
  if (base.fields.length!==next.fields.length || local.fields.length<base.fields.length ||
    next.fields.some((f,i) => f.type!==base.fields[i].type || f.required!==base.fields[i].required ||
      base.fields.some((old,j) => i!==j && old.name.trim().toLowerCase()===f.name.trim().toLowerCase())))
    return fail('Cấu trúc cột đã thay đổi. Hãy nhập thành sổ riêng để bảo toàn dữ liệu.')
  const entries = [local.name,...local.fields.slice(0,base.fields.length).map(f=>f.name)].map((name,i) => {
    const before = i ? base.fields[i-1].name : base.title
    const incoming = i ? next.fields[i-1].name : next.title
    const conflict = name!==before && incoming!==before && name!==incoming
    return { key:i?'column'+i:'title', local:name, before, incoming, conflict,
      suggested:name===before?incoming:name }
  })
  const mappingChanged = base.kind==='automation' && next.kind==='automation' &&
    (base.inspection.due!==next.inspection.due || base.inspection.team!==next.inspection.team)
  return {entries,next,mappingChanged}
}

export function mergeTemplate(local:Snapshot, value:unknown, choices:unknown):Snapshot {
  const {entries,next} = compare(local,value)
  const selections = choices as Decision
  const names = entries.map(row => {
    if (!row.conflict) return row.suggested
    const choice = selections?.[row.key]
    if (choice!=='local' && choice!=='incoming') return fail('Chọn cách xử lý mỗi tên đang xung đột.')
    return choice==='local'?row.local:row.incoming
  })
  const {name,fields} = definition({name:names[0],fields:local.fields.map((f,i)=>({...f,name:names[i+1] ?? f.name}))})
  return {name,fields,template:next}
}

// SPDX-License-Identifier: Apache-2.0
import { definition, type Definition } from '../registers/model.ts'
import { columns } from '../registers/inspection-list.ts'
import { invalidBlocks } from './invalid-block.ts'
import { privateText } from './private-text.ts'
import { defaultWorkspace, isWorkspace, type Block } from './workspace.ts'
import { palettes, isLabel, validLayout, type PageLayout } from './presentation.ts'

// Blocks someone can add to an application: a whole page, or a group of blocks for a page they have. The form, a register,
// a linked workflow and a filter by step belong to one application, so none of them can be shared this way.
export type PageLayoutKind = 'page' | 'blocks'
export const sharedPages = ['home', 'create', 'record'] as const
export const RESOURCE = 'resource.json'
export const resourceFormat = 'placetflow-resource/1'
type Header = { format:typeof resourceFormat; id:string; version:string; title:string }
export type Resource = Header & (
  | {kind:'register';fields:Definition['fields']}
  | {kind:'automation';fields:Definition['fields'];inspection:{due:number;team:number}}
  | {kind:'component';layout:PageLayout}
  | {kind:'theme';palette:typeof palettes[number]}
  | {kind:'page';use:PageLayoutKind;blocks:Block[]}
)
const exact = (v:unknown, keys:string):v is Record<string,unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).sort().join(' ') === keys.split(' ').sort().join(' ')

const flat = (blocks:Block[]):Block[] => blocks.flatMap(b => [b,...flat(b.children ?? [])])
function pageProblems(title:string, blocks:unknown):string[] {
  const workspace = {...defaultWorkspace(),pages:[{id:'page',kind:'custom',title,audience:[],nav:true,blocks}]}
  if (!Array.isArray(blocks) || !blocks.length || !isWorkspace(workspace)) {
    const at = invalidBlocks(blocks).map(x => 'K' + x.slice(1))
    return at.length ? at : ['Kiểm tra tên trang (tối đa 60 ký tự), loại khối và thiết lập của từng khối.']
  }
  const problems:string[] = []
  for (const b of flat(workspace.pages[0].blocks)) {
    const at = 'Khối “' + (b.title || b.id) + '” '
    if (b.type === 'form') problems.push(at + 'là biểu mẫu của một bước nên không chia sẻ riêng được.')
    if (b.register !== undefined) problems.push(at + 'đang trỏ tới một sổ dữ liệu. Bỏ sổ, người dùng mẫu sẽ chọn lại.')
    if (b.stages) problems.push(at + 'đang lọc theo bước của một quy trình. Bỏ bộ lọc bước.')
    if (b.action?.kind === 'start') problems.push(at + 'đang mở một quy trình khác. Đổi việc của nút đó hoặc bỏ nút.')
    if (b.action?.kind === 'page' && !sharedPages.some(id => id === (b.action as {page:string}).page)) problems.push(at + 'mở một trang riêng của ứng dụng gốc. Chọn trang home, create hoặc record.')
  }
  return [...problems,...privateText([title,blocks])]
}

export function resource(value:unknown):Resource {
  const invalid = () => new Error('Kiểm tra loại tài nguyên, tên, mã gói, phiên bản và các thuộc tính được phép.')
  if (!value || typeof value !== 'object') throw invalid()
  const v = value as Record<string,unknown>
  const header = 'format id version title kind '
  if (v.format !== resourceFormat || !isLabel(v.title) || typeof v.id !== 'string' || !/^[a-z][a-z0-9-]{2,39}$/.test(v.id) ||
      typeof v.version !== 'string' || !/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(v.version)) throw invalid()
  if (v.kind === 'component') {
    if (!exact(v,header+'layout') || !validLayout(v.layout) || v.layout.palette!==undefined) throw invalid()
  } else if (v.kind === 'page') {
    if (!exact(v,header+'use blocks') || (v.use!=='page' && v.use!=='blocks')) throw invalid()
    const problems = pageProblems(v.title,v.blocks)
    if (problems.length) throw new Error(problems.join(' '))
  } else if (v.kind === 'theme') {
    if (!exact(v,header+'palette') || !palettes.some(p => p===v.palette)) throw invalid()
  } else {
    const inspection = v.kind === 'automation'
    if ((!inspection && v.kind !== 'register') || !exact(v,header+(inspection?'fields inspection':'fields')) ||
        !Array.isArray(v.fields) || !v.fields.every(f => exact(f,'name type required') && typeof f.required==='boolean' && isLabel(f.name))) throw invalid()
    const book = definition({name:v.title,fields:v.fields})
    if (book.fields.some((f,i) => f.required !== (value as {fields:Definition['fields']}).fields[i].required)) throw invalid()
    if (inspection) {
      if (!exact(v.inspection,'due team') || typeof v.inspection.due !== 'number' || typeof v.inspection.team !== 'number') throw invalid()
      columns(book.fields,{due:v.inspection.due,team:v.inspection.team})
    }
  }
  return value as Resource
}

export type RegisterTemplate = Extract<Resource,{kind:'automation'|'register'}>
export function registerTemplate(value:unknown):RegisterTemplate {
  const template = resource(value)
  if (template.kind !== 'register' && template.kind !== 'automation') throw new Error('Chọn mẫu sổ hoặc tự động hóa từ Kho mẫu.')
  return template
}

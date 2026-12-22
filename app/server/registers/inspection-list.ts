// SPDX-License-Identifier: Apache-2.0
import { cell, fail, lifecycle, type Field, type Sheet } from './model.ts'

type Columns = { due:number; team:number }
type Mapping = Columns | string
type Result = { code:string; status:'pending'|'inactive'|'unmatched'|'due'|'invalid'; team?:string; due?:string }
export function expression({ due, team }:Columns) {
  return 'DUE(column(' + (due+1) + '), column(' + (team+1) + '))'
}

// The formula is a closed grammar for the same two typed column references as the visual editor.
export function columns(fields:Field[], mapping:Mapping):Columns {
  if (typeof mapping === 'string') {
    const pair = /^DUE\(\s*column\(([1-9]\d?)\),\s*column\(([1-9]\d?)\)\s*\)$/.exec(mapping.trim())
    if (!pair) return fail('Dùng DUE(column(2), column(1)) với số cột ngày, rồi số cột nhóm.')
    mapping = { due:Number(pair[1])-1, team:Number(pair[2])-1 }
  }
  if (!Number.isInteger(mapping.due) || fields[mapping.due]?.type !== 'date' ||
      !Number.isInteger(mapping.team) || fields[mapping.team]?.type !== 'text')
    return fail('Chọn cột ngày và cột mã nhóm phụ trách.')
  return { due:mapping.due, team:mapping.team }
}

const date = (value:unknown) => cell({name:'Ngày',type:'date',required:true},value)
export function inspectionList(sheet: Pick<Sheet,'rows'|'fields'|'reader'|'editor'>, mapping:Mapping, day:string) {
  date(day)
  if (sheet.rows.length > 1000) return fail('Chỉ kiểm tra tối đa 1.000 dòng mỗi lượt.')
  const { due, team } = columns(sheet.fields,mapping)
  const state = sheet.fields.findIndex(f => f.type === 'lifecycle')
  const results = sheet.rows.map((row):Result => {
    const code = row.code
    if (state >= 0 && row.fields[state] !== lifecycle.active) return {code,status:'inactive'}
    const deadline = row.fields[due]
    if (typeof deadline !== 'string') return {code,status:'invalid'}
    try { date(deadline) } catch { return {code,status:'invalid'} }
    if (deadline > day) return {code,status:'pending',due:deadline}
    const recipient = row.fields[team]
    if (typeof recipient !== 'string' || !recipient || (recipient !== sheet.reader && recipient !== sheet.editor))
      return {code,status:'unmatched',due:deadline}
    return {code,status:'due',team:recipient,due:deadline}
  })
  const ready = results.filter(r => r.status === 'due')
  const problems = results.filter(r => r.status === 'unmatched' || r.status === 'invalid')
  return { results, ready, problems }
}

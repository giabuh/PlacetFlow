// SPDX-License-Identifier: Apache-2.0
import { isDay } from '../workflow/day.ts'
import { fail, lifecycle, UNIT, type Field, type Sheet } from './model.ts'

type Columns = { due:number; team:number }
type Result = { code:string; status:'pending'|'inactive'|'unmatched'|'due'|'invalid'; team?:string; due?:string }
// A text column holds the id of a group, from the time before there were team columns.
export const dueColumn = (f:Field) => f.type === 'date' && !f.hidden
export const teamColumn = (f:Field) => (f.type === 'team' || f.type === 'text') && !f.hidden
export function columns(fields:Field[], mapping:Columns):Columns {
  if (!Number.isInteger(mapping.due) || !fields[mapping.due] || !dueColumn(fields[mapping.due]) ||
      !Number.isInteger(mapping.team) || !fields[mapping.team] || !teamColumn(fields[mapping.team]))
    return fail('Chọn cột ngày và cột nhóm phụ trách.')
  return { due:mapping.due, team:mapping.team }
}

// Rows in use whose day has come, whoever they belong to.
export function dueRows({ fields, rows }: Pick<Sheet,'rows'|'fields'>, due:number, day:string) {
  const state = fields.findIndex(f => f.type === 'lifecycle')
  return rows.filter(r => (state < 0 || r.fields[state] === lifecycle.active) && isDay(r.fields[due]) && r.fields[due] <= day)
}

export function inspectionList(sheet: Pick<Sheet,'rows'|'fields'|'reader'|'editor'|'unit'|'teams'>, mapping:Columns, day:string) {
  if (!isDay(day)) return fail('Ngày kiểm tra không hợp lệ.')
  if (sheet.rows.length > 1000) return fail('Chỉ kiểm tra tối đa 1.000 dòng mỗi lượt.')
  const { due, team } = columns(sheet.fields,mapping)
  const state = sheet.fields.findIndex(f => f.type === 'lifecycle')
  const results = sheet.rows.map((row):Result => {
    const code = row.code
    if (state >= 0 && row.fields[state] !== lifecycle.active) return {code,status:'inactive'}
    const deadline = row.fields[due]
    if (!isDay(deadline)) return {code,status:'invalid'}
    if (deadline > day) return {code,status:'pending',due:deadline}
    const recipient = row.fields[team]
    if (typeof recipient !== 'string' || !recipient || (sheet.fields[team].type === 'team'
      ? !sheet.teams?.some(t => t.id === recipient) || recipient.startsWith(UNIT) && recipient !== UNIT + sheet.unit : recipient !== sheet.reader && recipient !== sheet.editor))
      return {code,status:'unmatched',due:deadline}
    return {code,status:'due',team:recipient,due:deadline}
  })
  const ready = results.filter(r => r.status === 'due')
  const problems = results.filter(r => r.status === 'unmatched' || r.status === 'invalid')
  return { results, ready, problems }
}

// SPDX-License-Identifier: Apache-2.0
import { isDay } from '../workflow/day.ts'
import { fail, lifecycle, UNIT, type Field, type Sheet } from './model.ts'

type Columns = { due:number; team:number }
type Result = { code:string; status:'pending'|'inactive'|'unmatched'|'due'|'invalid'; team?:string; due?:string }
// A text column holds the id of a group, from the time before there were team columns.
export const dueColumn = (f:Field) => f.type === 'date' && !f.hidden
export const teamColumn = (f:Field) => (f.type === 'team' || f.type === 'text') && !f.hidden
// Late only after its day, however early the reminder came. Below zero: so many days are left.
export const daysLate = (deadline:string, day:string) => Math.round((Date.parse(day) - Date.parse(deadline)) / 86_400_000)
export function columns(fields:Field[], mapping:Columns):Columns {
  if (!Number.isInteger(mapping.due) || !fields[mapping.due] || !dueColumn(fields[mapping.due]) ||
      !Number.isInteger(mapping.team) || !fields[mapping.team] || !teamColumn(fields[mapping.team]))
    return fail('Chọn cột ngày và cột nhóm phụ trách.')
  return { due:mapping.due, team:mapping.team }
}

// How many days before its day a row is due. dueFrom: the first day it is; SQL 055 (register_due_from) says the same.
export const LEADS = [0, 7, 14, 30]
export const dueFrom = (deadline:string, before = 0) => new Date(Date.parse(deadline) - before * 86_400_000).toISOString().slice(0, 10)

export function inspectionList(sheet: Pick<Sheet,'rows'|'fields'|'readers'|'editor'|'unit'|'teams'>, mapping:Columns & { before?:number }, day:string) {
  if (!isDay(day)) return fail('Ngày kiểm tra không hợp lệ.')
  if (sheet.rows.length > 1000) return fail('Chỉ kiểm tra tối đa 1.000 dòng mỗi lượt.')
  const { due, team } = columns(sheet.fields,mapping)
  const state = sheet.fields.findIndex(f => f.type === 'lifecycle')
  const results = sheet.rows.map((row):Result => {
    const code = row.code
    if (state >= 0 && row.fields[state] !== lifecycle.active) return {code,status:'inactive'}
    const deadline = row.fields[due]
    if (!isDay(deadline)) return {code,status:'invalid'}
    if (dueFrom(deadline,mapping.before) > day) return {code,status:'pending',due:deadline}
    const recipient = row.fields[team]
    if (typeof recipient !== 'string' || !recipient || (sheet.fields[team].type === 'team'
      ? !sheet.teams?.some(t => t.id === recipient) || recipient.startsWith(UNIT) && recipient !== UNIT + sheet.unit : !sheet.readers?.includes(recipient) && recipient !== sheet.editor))
      return {code,status:'unmatched',due:deadline}
    return {code,status:'due',team:recipient,due:deadline}
  })
  const ready = results.filter(r => r.status === 'due')
  const problems = results.filter(r => r.status === 'unmatched' || r.status === 'invalid')
  return { results, ready, problems }
}

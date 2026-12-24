// SPDX-License-Identifier: Apache-2.0
// The history of a register in words.
import type { Change } from '../../../../server/registers/routes.ts'
import { showCell, type Field, type Team } from '../../../../server/registers/model.ts'
import { showDay } from '../../../../server/workflow/day.ts'
import { t } from '../../core/terms.ts'
import { sharedWords, type Shared } from './share.ts'

const RETIRE: Record<string, string> = { 'request-retirement': 'Yêu cầu ngừng sử dụng', 'approve-retirement': 'Duyệt ngừng sử dụng', 'decline-retirement': 'Từ chối ngừng sử dụng' }
const quote = (list: string[]) => list.map((x) => `“${x}”`).join(', ')

function columnWords(before: Field[], after: Field[]): string {
  const added = after.slice(before.length).map((f) => f.name)
  const old = before.map((f, i) => [f, after[i]!] as const)
  return [
    added.length && `Thêm cột ${quote(added)}`,
    ...old.filter(([a, b]) => a.name !== b.name).map(([a, b]) => `Đổi tên cột “${a.name}” thành “${b.name}”`),
    old.some(([a, b]) => !a.hidden && b.hidden) && `Ẩn cột ${quote(old.filter(([a, b]) => !a.hidden && b.hidden).map(([, b]) => b.name))}`,
    old.some(([a, b]) => a.hidden && !b.hidden) && `Hiện lại cột ${quote(old.filter(([a, b]) => a.hidden && !b.hidden).map(([, b]) => b.name))}`,
  ].filter(Boolean).join('. ') || 'Lưu các cột'
}

// What a cell held and holds, short enough for one line of the history.
const LONG = 80
function cellWords(field: Field | undefined, value: unknown, teams: Team[]): string {
  const text = value === '' || value == null ? '(trống)' : field ? showCell(field, value as string | number, teams) : String(value)
  return text.length > LONG ? text.slice(0, LONG).trimEnd() + '…' : text
}

export function changeWords({ action, details: d }: Pick<Change, 'action' | 'details'>, fields: Field[], teams: Team[]): string {
  const column = `“${fields[d.column as number]?.name ?? 'cột cũ'}”`, reason = d.reason ? `. Lý do: ${d.reason}` : ''
  const team = (id: string) => teams.find((x) => x.id === id)?.name ?? String(id)
  switch (action) {
    case 'insert': return Number(d.count) > 1 ? `Nhập ${d.count} dòng` : 'Thêm dòng'
    // Changes from before the values were kept only name the column.
    case 'edit': if ('before' in d) { const field = fields[d.column as number]; return `${field?.name ?? 'Cột cũ'}: ${cellWords(field, d.before, teams)} → ${cellWords(field, d.after, teams)}${reason}` }
      return `${d.reason ? 'Đổi' : 'Sửa'} ${column}${reason}`
    case 'share': { const to = sharedWords(d as Shared, team); return to ? `Chia sẻ: ${to}` : 'Ngừng chia sẻ' }
    case 'rename': return `Đổi tên sổ từ “${d.before}” thành “${d.after}”`
    case 'columns': return columnWords(d.before as Field[], d.after as Field[])
    case 'code': return `Đổi mã từ ${d.before} thành ${d.after}`
    case 'fill': return `Điền ${column} cho ${d.count} dòng còn trống`
    case 'remove': return `Xóa dòng ${d.code}`
    case 'retire': return 'Ngừng dùng sổ'
    case 'reopen': return 'Dùng lại sổ'
    case 'checked': return `Đã kiểm tra. Lần tới: ${showDay(d.after)}`
    case 'withdraw': return `Gỡ dòng của một ${t('deNghi')} đã rút lại`
    case 'upgrade': return 'Cập nhật theo mẫu mới'
    case 'detach': return 'Ngừng nhận cập nhật từ mẫu'
    case 'restore-template': return 'Khôi phục mẫu trước'
    default: return RETIRE[action] ? RETIRE[action] + reason : 'Thay đổi khác'
  }
}

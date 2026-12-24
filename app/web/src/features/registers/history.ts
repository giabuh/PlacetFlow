// SPDX-License-Identifier: Apache-2.0
// The history of a register in words.
import type { Change } from '../../../../server/registers/routes.ts'
import type { Field, Team } from '../../../../server/registers/model.ts'
import { showDay } from '../../../../server/workflow/day.ts'
import { t } from '../../core/terms.ts'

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

export function changeWords({ action, details: d }: Pick<Change, 'action' | 'details'>, fields: Field[], teams: Team[]): string {
  const column = `“${fields[d.column as number]?.name ?? 'cột cũ'}”`, reason = d.reason ? `. Lý do: ${d.reason}` : ''
  const team = (id: unknown) => teams.find((x) => x.id === id)?.name ?? String(id)
  switch (action) {
    case 'insert': return Number(d.count) > 1 ? `Nhập ${d.count} dòng` : 'Thêm dòng'
    case 'edit': return `${d.reason ? 'Đổi' : 'Sửa'} ${column}${reason}`
    case 'share': return d.reader || d.editor ? `Chia sẻ: ${[d.reader && `${team(d.reader)} được xem`, d.editor && `${team(d.editor)} được sửa`].filter(Boolean).join(', ')}` : 'Ngừng chia sẻ'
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

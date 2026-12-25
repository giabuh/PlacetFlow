// SPDX-License-Identifier: Apache-2.0
// Who a register is open to, in words: under its name, in its history and after sharing.
import { UNIT, type Sheet, type Team } from '../../../../server/registers/model.ts'
import type { Sees } from '../../../../server/registers/service.ts'
import { number } from '../../core/format.ts'

// reader: how the history kept the one group there could be, before there were several.
export type Shared = Pick<Sheet, 'readers' | 'editor' | 'unit' | 'unit_edit'> & { reader?: string | null }
type Name = (id: string) => string
const groups = (s: Shared) => [
  ...s.unit ? [{ id: UNIT + s.unit, edit: !!s.unit_edit }] : [], ...s.editor ? [{ id: s.editor, edit: true }] : [], ...(s.readers ?? (s.reader ? [s.reader] : [])).filter((id) => id !== s.editor).map((id) => ({ id, edit: false })),
]
const may = (name: string, edit: boolean) => `${name} được ${edit ? 'sửa' : 'xem'}`
// The person finds their own group among names that look alike.
export const ownName = ({ id, name }: Team, own: string[]): string => (own.includes(id) ? `${name} (nhóm của bạn)` : name)
export const sharedWords = (s: Shared, name: Name): string => {
  const all = groups(s), read = all.filter((g) => !g.edit).map((g) => name(g.id)), last = read.pop()
  return [...all.filter((g) => g.edit).map((g) => may(name(g.id), true)), ...last ? [may(read.length ? `${read.join(', ')} và ${last}` : last, false)] : []].join(', ')
}
// One line for each group, with how many people that is now.
export const seenLines = (s: Shared, sees: Sees[], name: Name): string[] => groups(s).map(({ id, edit }) => {
  const now = sees.find((x) => x.group === id)
  return may(name(id), edit) + (now?.others == null ? '.' : now.others ? `: ${number(now.others)} người${now.me ? ' khác' : ''}.` : now.me ? ': hiện chỉ có bạn trong nhóm này.' : ': hiện chưa có ai trong nhóm này.')
})

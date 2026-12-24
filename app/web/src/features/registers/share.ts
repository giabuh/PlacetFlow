// SPDX-License-Identifier: Apache-2.0
// Who a register is open to, in words: under its name, in its history and after sharing.
import { UNIT, type Sheet } from '../../../../server/registers/model.ts'
import type { Sees } from '../../../../server/registers/service.ts'
import { number } from '../../core/format.ts'

export type Shared = Pick<Sheet, 'reader' | 'editor' | 'unit' | 'unit_edit'>
type Name = (id: string) => string
const groups = (s: Shared) => [
  ...s.unit ? [{ id: UNIT + s.unit, edit: !!s.unit_edit }] : [], ...s.editor ? [{ id: s.editor, edit: true }] : [], ...s.reader && s.reader !== s.editor ? [{ id: s.reader, edit: false }] : [],
]
const may = (name: string, edit: boolean) => `${name} được ${edit ? 'sửa' : 'xem'}`
export const sharedWords = (s: Shared, name: Name): string => groups(s).map((g) => may(name(g.id), g.edit)).join(', ')
// One line for each group, with how many people that is now.
export const seenLines = (s: Shared, sees: Sees[], name: Name): string[] => groups(s).map(({ id, edit }) => {
  const now = sees.find((x) => x.group === id)
  return may(name(id), edit) + (now?.others == null ? '.' : now.others ? `: ${number(now.others)} người${now.me ? ' khác' : ''}.` : now.me ? ': hiện chỉ có bạn trong nhóm này.' : ': hiện chưa có ai trong nhóm này.')
})

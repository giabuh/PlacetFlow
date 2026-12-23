// SPDX-License-Identifier: Apache-2.0
// A list the whole app reads (the tasks, one's requests, ...). Each stands alone: one that fails keeps its last answer and says so in its
// own place, and the others go on. Neither loaded nor failed: the first answer is still on its way, so nothing may be said about it.
import { shallowReactive } from 'vue'

export type SharedList<T> = { value: T; loaded: boolean; failed: string; load: () => Promise<void> }

export function sharedList<T>(read: () => Promise<T>, empty: T): SharedList<T> {
  let turn = 0
  const list: SharedList<T> = shallowReactive({ value: empty, loaded: false, failed: '', async load() {
    const mine = ++turn
    try {
      const value = await read()
      if (mine === turn) Object.assign(list, { value, loaded: true, failed: '' })
    } catch (e) {
      // An older answer than the last one asked for says nothing any more.
      if (mine === turn) list.failed = (e as Error)?.message || 'Lỗi không rõ'
    }
  } })
  return list
}

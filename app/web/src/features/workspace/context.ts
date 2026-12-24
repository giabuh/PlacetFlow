// SPDX-License-Identifier: Apache-2.0
import { inject, type ComputedRef, type InjectionKey } from 'vue'
import type { Device } from '../../../../server/studio/workspace.ts'
import type { ResolvedPage } from '../../../../server/studio/app.ts'
import type { RecordValue, WorkspaceView } from '../../../../server/workspaces/types.ts'
import type { BlockData } from './data.ts'

export type PageContext = { page: ResolvedPage; app: WorkspaceView; data: BlockData; device: Device; designing: boolean }
export const PAGE: InjectionKey<ComputedRef<PageContext>> = Symbol('application page')
// The open record's values with what is being typed over them, for the conditions of blocks. Apart from PAGE, so a key press
// draws no block again and reads nothing from the server.
export const VALUES: InjectionKey<ComputedRef<Record<string, RecordValue> | undefined>> = Symbol('values of the page')
// Where the reader stands in the first list of the page, kept while they open a case and come back: the chip or step and the page of the list
// in the address, the search in memory only, since it may be a person's name.
export type ListAt = { buoc?: string; trang?: string; tim?: string }
export const LIST_AT: InjectionKey<{ at: ComputedRef<ListAt>; put: (at: ListAt) => void }> = Symbol('place in the list')
export const usePage = () => inject(PAGE)!

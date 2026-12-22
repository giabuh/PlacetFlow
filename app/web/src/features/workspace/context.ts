// SPDX-License-Identifier: Apache-2.0
import { inject, type ComputedRef, type InjectionKey } from 'vue'
import type { Device } from '../../../../server/studio/workspace.ts'
import type { ResolvedPage } from '../../../../server/studio/app.ts'
import type { WorkspaceView } from '../../../../server/workspaces/types.ts'
import type { BlockData } from './data.ts'

export type PageContext = { page: ResolvedPage; app: WorkspaceView; data: BlockData; device: Device; designing: boolean }
export const PAGE: InjectionKey<ComputedRef<PageContext>> = Symbol('application page')
export const usePage = () => inject(PAGE)!

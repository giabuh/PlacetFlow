// SPDX-License-Identifier: Apache-2.0
// From a figure to the list behind it, inside the application (#/ung-dung/:key?buoc=<stage>).
import type { WorkspaceSummary } from '../../../../server/workspaces/types.ts'
import { t } from '../../core/terms.ts'
import { routeOf } from '../../core/router.ts'
import { inline } from '../workspace/view.ts'

export type AppRef = Pick<WorkspaceSummary, 'key' | 'name' | 'subject' | 'manage'>
// Every case still open, whatever its step.
export const OPEN = 'dang-mo'

export const appOf = (apps: AppRef[] | undefined, key: string): AppRef | undefined => apps?.find((a) => a.key === key)
// Only someone who manages the application sees every case in its list. For anyone else the list would show fewer than the figure says.
// A figure of nothing has no list to open.
export const listBehind = (app: AppRef | undefined, stage: string, count: number): string | null => (app?.manage && count > 0 ? routeOf('app', { key: app.key }, { buoc: stage }) : null)
// What the cases are called inside a sentence.
export const nounOf = (app: AppRef | undefined): string => (app?.subject ? inline(app.subject) : t('hoSo'))

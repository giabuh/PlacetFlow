// SPDX-License-Identifier: Apache-2.0
// GET /api/tasks/:id as the pages of a step read it: the answer is not checked again here, so what the engine leaves open is named.
import type { DeviceKind } from '../../../../server/canvas/types.ts'
import type { TaskImpactResponse } from '../../../../server/ekg/types.ts'
import type { TaskDetailResponse, VerdictBy } from '../../../../server/requests/types.ts'
import type { FormFieldView } from './Fields.vue'

export type TaskDetailView = Omit<TaskDetailResponse, 'form' | 'ai' | 'process' | 'initiator' | 'staffData' | 'initiatorName' | 'amount' | 'empty'> & {
  empty?: TaskDetailResponse['empty']
  form: FormFieldView[]
  ai: { verdict: string; review: string; by: VerdictBy; aiNgoai?: boolean } | null
  process?: string
  initiator?: string
  initiatorName?: string | null
  amount?: number | null
  title?: string
  impact?: TaskImpactResponse | null
  staffData?: Array<{ step: string | null; fields: Array<{ id: string; name: string | null; value: unknown; device?: DeviceKind }> }>
}
const detailOf = (task: TaskDetailView, id: string): string => { const v = task.details?.find((d) => d.id === id)?.value; return v != null && v !== '—' ? String(v).trim() : '' }
// The case by its own name; the step's name stands in for one that has none.
export const caseTitleOf = (task: TaskDetailView, record?: { title: string }): string => detailOf(task, 'title') || task.title || record?.title || task.name

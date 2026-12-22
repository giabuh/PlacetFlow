// SPDX-License-Identifier: Apache-2.0
// The data of an open application, from /api/workspaces. The server filters everything for the viewer.
import type { ApiOptions } from '../../core/api.ts'
import type { RecordDetail, RecordPage } from '../../../../server/workspaces/types.ts'
import type { Sheet } from '../../../../server/registers/model.ts'
import type { BlockAct, BlockData, RecordQuery } from './data.ts'

export type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
export const workspacePath = (key: string) => '/workspaces/' + encodeURIComponent(key)

export function recordsPath(key: string, { scope, stages, q, limit, offset }: RecordQuery): string {
  const query = new URLSearchParams()
  if (scope && scope !== 'all') query.set('scope', scope)
  if (stages?.length) query.set('stage', stages.join(','))
  if (q?.trim()) query.set('q', q.trim())
  if (limit) query.set('limit', String(limit))
  if (offset) query.set('offset', String(offset))
  const text = query.toString()
  return workspacePath(key) + '/records' + (text && '?' + text)
}
export const liveData = (key: string, api: CallApi, act: (a: BlockAct) => void, record?: RecordDetail): BlockData => ({
  records: (q) => api<RecordPage>(recordsPath(key, q)),
  record,
  register: (id) => api<Sheet>('/registers/' + encodeURIComponent(id)),
  act,
})

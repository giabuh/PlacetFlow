// SPDX-License-Identifier: Apache-2.0
// The data of an open application, from /api/workspaces. The server filters everything for the viewer.
import type { ApiOptions } from '../../core/api.ts'
import type { MeasurePage, RecordDetail, RecordPage } from '../../../../server/workspaces/types.ts'
import type { Sheet } from '../../../../server/registers/model.ts'
import type { BlockAct, BlockData, MeasureQuery, RecordQuery } from './data.ts'

export type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
export const workspacePath = (key: string) => '/workspaces/' + encodeURIComponent(key)

const narrow = ({ scope, stages }: RecordQuery): URLSearchParams => {
  const query = new URLSearchParams()
  if (scope && scope !== 'all') query.set('scope', scope)
  if (stages?.length) query.set('stage', stages.join(','))
  return query
}
export function measurePath(key: string, { by, field, sum, ...rest }: MeasureQuery): string {
  const query = narrow(rest)
  for (const [name, value] of Object.entries({ by, field, sum })) if (value) query.set(name, value)
  const text = query.toString()
  return workspacePath(key) + '/measure' + (text && '?' + text)
}
export function recordsPath(key: string, { q, limit, offset, ...rest }: RecordQuery): string {
  const query = narrow(rest)
  if (q?.trim()) query.set('q', q.trim())
  if (limit) query.set('limit', String(limit))
  if (offset) query.set('offset', String(offset))
  const text = query.toString()
  return workspacePath(key) + '/records' + (text && '?' + text)
}
export const liveData = (key: string, api: CallApi, act: (a: BlockAct) => void, mayStart: (workflow: string) => boolean, record?: RecordDetail): BlockData => ({
  records: (q) => api<RecordPage>(recordsPath(key, q)),
  measure: (q) => api<MeasurePage>(measurePath(key, q)),
  record,
  register: (id) => api<Sheet>('/registers/' + encodeURIComponent(id)),
  file: (id, field, at) => api<Blob>(`${workspacePath(key)}/records/${encodeURIComponent(id)}/files/${encodeURIComponent(field)}${at === undefined ? '' : '/' + at}`),
  act,
  mayStart,
})

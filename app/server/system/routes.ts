// SPDX-License-Identifier: Apache-2.0
// The health of the core services, for the system administrator.
import type { FastifyInstance } from 'fastify'
import { HttpError } from '../errors.ts'
import type { Ctx } from '../index.ts'
import { isSystemAdmin, measureStatus } from './status.ts'
import type { HopDenStatus, StatusFetch, SystemStatusResponse } from './types.ts'

export function systemRoutes(app: FastifyInstance, ctx: Ctx): void {
const { gw, bffToken, deps, hopDenOutbox } = ctx

app.get('/api/admin/status', async (req): Promise<SystemStatusResponse> => {
  if (!isSystemAdmin(req.user.roles)) throw new HttpError(403, 'Chỉ quản trị hệ thống được dùng chức năng này')
  return measureStatus({ gw, bffToken, fetch: deps.fetch as StatusFetch | undefined, env: deps.env, hopDenStatus: hopDenOutbox ? () => hopDenOutbox.status() as Promise<HopDenStatus> : undefined })
})
}

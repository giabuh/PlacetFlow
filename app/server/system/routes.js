// SPDX-License-Identifier: Apache-2.0
// The health of the core services, for the system administrator.
import { HttpError } from '../errors.js'
import { isSystemAdmin, measureStatus } from './status.js'

export function systemRoutes(app, ctx) {
const { gw, bffToken, deps, hopDenOutbox } = ctx

app.get('/api/admin/status', async (req) => {
  if (!isSystemAdmin(req.user.roles)) throw new HttpError(403, 'Chỉ quản trị hệ thống được dùng chức năng này')
  return measureStatus({ gw, bffToken, fetch: deps.fetch, env: deps.env, hopDenStatus: hopDenOutbox ? () => hopDenOutbox.status() : undefined })
})
}

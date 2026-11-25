// SPDX-License-Identifier: Apache-2.0
// Which tools a person is shown (tools/list), by role. Hiding is a courtesy: the routes a tool calls still enforce the real permission.
import { SYSTEM_ADMIN } from '../org/users.js'
import { CONFIG_ROLE } from '../org/config.js'
import { ADMIN_ROLE } from '../workflow/ownership.js'

export const AUD = { BGD: CONFIG_ROLE, QTQT: ADMIN_ROLE, QTHT: SYSTEM_ADMIN, TRUONG: 'truong-don-vi' }
export const isUnitHead = (roles) => roles.some((r) => r.startsWith('truong-'))
// shortcut: unit heads detected by the truong- role prefix that org/units.js generates; read ns_don_vi.nhom_truong if custom head roles appear
export const sees = (tool, roles) => tool.for === 'anyone' || tool.for.some((a) => a === AUD.TRUONG ? isUnitHead(roles) : roles.includes(a))

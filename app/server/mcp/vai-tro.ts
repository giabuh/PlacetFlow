// SPDX-License-Identifier: Apache-2.0
// Which tools a person is shown (tools/list), by role. Hiding is a courtesy: the routes a tool calls still enforce the real permission.
import { SYSTEM_ADMIN } from '../org/users.ts'
import { CONFIG_ROLE } from '../org/config.ts'
import { ADMIN_ROLE } from '../workflow/ownership.ts'
import type { ToolAudience } from './types.ts'

export const AUD = { BGD: CONFIG_ROLE, QTQT: ADMIN_ROLE, QTHT: SYSTEM_ADMIN, TRUONG: 'truong-don-vi' } as const
// heads: the approver roles of units (ns_don_vi.nhom_truong); without it, the truong- prefix org/units.ts generates is the fallback.
export const isUnitHead = (roles: readonly string[], heads?: ReadonlySet<string> | null): boolean => (heads ? roles.some((r) => heads.has(r)) : roles.some((r) => r.startsWith('truong-')))
export const sees = (tool: { for: ToolAudience }, roles: readonly string[], heads?: ReadonlySet<string> | null): boolean => tool.for === 'anyone' || tool.for.some((a) => a === AUD.TRUONG ? isUnitHead(roles, heads) : roles.includes(a))

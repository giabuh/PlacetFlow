// SPDX-License-Identifier: Apache-2.0
// The quick fixes only the browser can make: it holds the person's roles, and "understood" is session state.
import { defaultManager } from '../shared/managers.js'

export const MANAGER_CODES = ['managers-empty', 'managers-unknown', 'managers-admin', 'managers-not-mine']
export const ACK_CODES = ['not-found-unhandled']
export const ackKey = (f) => `${f.code}|${f.node ?? ''}|${f.var ?? ''}`

// The server's own `finding.fix` wins; this fills the ones it cannot make.
export function browserFix(finding, _graph, { userRoles = [], catalogRoles = [] } = {}) {
  if (finding.fix || !MANAGER_CODES.includes(finding.code)) return null
  const m = defaultManager(userRoles, catalogRoles)
  if (!m) return null
  return { id: 'managers', label: 'Giao cho nhóm của tôi', ops: [{ op: 'setProcess', path: 'process.managers', value: [m] }] }
}

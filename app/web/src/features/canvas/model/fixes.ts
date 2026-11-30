// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The quick fixes only the browser can make: it holds the person's roles, and "understood" is session state.
import { defaultManager } from './managers.ts'

export const MANAGER_CODES = ['managers-empty', 'managers-unknown', 'managers-admin', 'managers-not-mine']
export const ACK_CODES = ['not-found-unhandled']
export const ackKey = (f) => `${f.code}|${f.node ?? ''}|${f.var ?? ''}`

// The server's own `finding.fix` wins; this fills the ones it cannot make.
export function browserFix(finding, _graph, { userRoles = [], catalogRoles = [] } = {}) {
  // The AI never says who may send; opening to everyone is one click, choosing groups is a click on the finding itself.
  if (!finding.fix && finding.code === 'starters-empty') return { id: 'starters', label: 'Để mọi người cùng gửi', ops: [{ op: 'setProcess', path: 'process.starters', value: null }] }
  if (finding.fix || !MANAGER_CODES.includes(finding.code)) return null
  const m = defaultManager(userRoles, catalogRoles)
  if (!m) return null
  return { id: 'managers', label: 'Giao cho nhóm của tôi', ops: [{ op: 'setProcess', path: 'process.managers', value: [m] }] }
}

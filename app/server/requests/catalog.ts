// SPDX-License-Identifier: Apache-2.0
// A process with no candidate starter groups is open to everyone; otherwise one of the user's roles must match.
import type { IdentityLink } from './types.ts'

export const canStart = (links: IdentityLink[], roles: string[]): boolean => {
  const groups = links.filter((l) => l.type === 'candidate')
  return !groups.length || groups.some((l) => roles.includes(l.group!))
}

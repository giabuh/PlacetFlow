// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// A process with no candidate starter groups is open to everyone; otherwise one of the user's roles must match.
export const canStart = (links, roles) => {
  const groups = links.filter((l) => l.type === 'candidate')
  return !groups.length || groups.some((l) => roles.includes(l.group))
}

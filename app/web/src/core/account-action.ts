// SPDX-License-Identifier: Apache-2.0
// Changing a password and registering a fingerprint happen on Keycloak's own pages (kc_action), which come back to the address they
// left from. How it ended is told once, by the page the person comes back to.
export type AccountAction = { action: string; status: string }
let last: (AccountAction & { hash: string }) | null = null

// kc.onActionUpdate: called while the app starts, when the address is already the one the person left from.
export function noteAction(status: string, action?: string): void {
  last = { action: action ?? '', status, hash: location.hash }
}
export function takeAction(hash: string): AccountAction | null {
  const found = last?.hash === hash ? last : null
  last = null
  return found
}

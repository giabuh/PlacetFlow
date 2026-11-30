// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Who a tool acts as: the person's own web token, got by exchange for the `sub` the MCP token proved, and kept until just
// before it expires. The tools then call the app's routes with it, so the routes' own checks decide what the person may do.
const SKEW = 30_000

// shortcut: one entry per person who ever connected, never evicted; bound it if the app serves many thousands.
export function createNguoi({ tokenFor, verifyUser, now = Date.now }) {
  const kept = new Map()
  return async (sub) => {
    const hit = kept.get(sub)
    if (hit && hit.until > now()) return hit.value
    const { access_token, expires_in } = await tokenFor(sub)
    const authorization = `Bearer ${access_token}`
    const value = { user: await verifyUser(authorization), authorization }
    kept.set(sub, { value, until: now() + expires_in * 1000 - SKEW })
    return value
  }
}

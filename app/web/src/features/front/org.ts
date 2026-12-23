// SPDX-License-Identifier: Apache-2.0
// The organization's public name and words, for the pages opened without an account. null: the server did not answer.
import type { PublicOrgResponse } from '../../../../server/org/types.ts'

export async function publicOrg(fetchFn: typeof fetch = fetch): Promise<PublicOrgResponse | null> {
  try {
    const res = await fetchFn('/public/to-chuc')
    return res.ok ? await res.json() as PublicOrgResponse : null
  } catch { return null }
}

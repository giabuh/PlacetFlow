// SPDX-License-Identifier: Apache-2.0
// The page of somebody who is not signed in: the front door of the organization, or on a demo installation the page that shows what
// PlacetFlow is (D54).
import { createApp, h } from 'vue'
import type { PublicOrgResponse } from '../../../../server/org/types.ts'
import { applyConfig } from '../../core/terms.ts'
import type { LandingSample } from '../landing/sample.ts'
import { publicOrg } from './org.ts'

// sample: only a demo installation serves the file, and only for the sample that runs there.
export async function whatToShow(fetchFn: typeof fetch = fetch): Promise<{ org: PublicOrgResponse | null; sample: LandingSample | null }> {
  const org = await publicOrg(fetchFn)
  if (!org?.mau) return { org, sample: null }
  try {
    const res = await fetchFn('/landing/mau.json')
    return { org, sample: res.ok ? (await res.json() as Record<string, LandingSample>)[org.mau] ?? null : null }
  } catch { return { org, sample: null } }
}

export async function showFront(login: (opts?: { loginHint?: string }) => unknown): Promise<void> {
  const { org, sample } = await whatToShow()
  if (org) applyConfig(org)
  document.title = sample ? 'PlacetFlow' : org?.orgName || 'PlacetFlow'
  const page = sample ? (await import('../landing/Landing.vue')).default : (await import('./FrontDoor.vue')).default
  createApp({ render: () => h(page as typeof import('./FrontDoor.vue').default, { org, sample, login } as never) }).mount('#app')
}

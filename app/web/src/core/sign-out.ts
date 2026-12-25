// SPDX-License-Identifier: Apache-2.0
// Signing out ends at the front door (D76): the next person on this computer does not start on the last page of the one before.
import type Keycloak from 'keycloak-js'

type Account = Pick<Keycloak, 'refreshToken' | 'clientId' | 'createLogoutUrl' | 'logout'>
const PATIENCE = 8000

// Keycloak checks the address to return to against a list that the administrator may have narrowed, and a refused one leaves the person,
// still signed in, on its error page. Ending the session by its own token names no address. Whatever does not end that way (no answer,
// a session already over) goes the usual way through Keycloak.
export async function signOutTo(kc: Account, door: string, go: (url: string) => void): Promise<void> {
  const ended = !!kc.refreshToken && await fetch(kc.createLogoutUrl({ logoutMethod: 'POST' }), {
    method: 'POST', body: new URLSearchParams({ client_id: kc.clientId!, refresh_token: kc.refreshToken }), signal: AbortSignal.timeout(PATIENCE),
  }).then((res) => res.ok, () => false)
  if (ended) go(door)
  else await kc.logout({ redirectUri: door })
}

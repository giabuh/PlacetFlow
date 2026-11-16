// SPDX-License-Identifier: Apache-2.0
// The consent page has no user bean, and an SSO session skips the password step, so the user cannot
// tell which account is granting. Ask Keycloak who the SSO session is (prompt=none, PKCE, same origin).
(async () => {
  const el = document.getElementById('kc-oauth-account')
  if (!el || !window.crypto?.subtle) return
  try {
    const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    const verifier = b64(crypto.getRandomValues(new Uint8Array(32)))
    const challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
    const redirect = location.origin + '/'
    const q = new URLSearchParams({ client_id: 'placetflow-web', response_type: 'code', scope: 'openid profile', prompt: 'none',
      redirect_uri: redirect, code_challenge: challenge, code_challenge_method: 'S256', state: 'who' })
    const r = await fetch(el.dataset.auth + '/auth?' + q, { credentials: 'same-origin' })
    const code = new URL(r.url).searchParams.get('code')
    if (!code) return
    const t = await fetch(el.dataset.auth + '/token', { method: 'POST', credentials: 'same-origin',
      body: new URLSearchParams({ grant_type: 'authorization_code', client_id: 'placetflow-web', code, redirect_uri: redirect, code_verifier: verifier }) })
    const c = JSON.parse(decodeURIComponent(escape(atob((await t.json()).id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))))
    el.append(el.dataset.prefix + ' ')
    const b = document.createElement('b')
    b.textContent = c.preferred_username || c.email
    el.append(b)
    if (c.name && c.name !== b.textContent) el.append(' (' + c.name + ')')
    el.append('.')
    el.hidden = false
  } catch (e) { /* shortcut: no account line if the silent login fails; the switch link stays */ }
})()

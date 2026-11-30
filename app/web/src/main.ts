// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { createApp } from 'vue'
import App from './App.vue'
import { kc, api } from './core/api.ts'
import { startupConfig } from './core/terms.ts'
import './fonts.ts'
import './theme.css'

// Signed out (or Keycloak unreachable): the public landing page; its login buttons come back to this URL.
const signedIn = await kc.init({ onLoad: 'check-sso', pkceMethod: 'S256', checkLoginIframe: false }).catch(() => false)
if (signedIn) {
  await startupConfig(api)
  createApp(App).mount('#app')
} else {
  // A broken landing must not leave a blank page: fall back to the login screen.
  try {
    const { showLanding } = await import('./features/landing/landing.ts')
    await showLanding(document.getElementById('app'), { login: (opts) => kc.login(opts) })
  } catch { await kc.login() }
}

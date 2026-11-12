// SPDX-License-Identifier: Apache-2.0
import { createApp } from 'vue'
import App from './App.vue'
import { kc, api } from './core/api.js'
import { startupConfig } from './core/terms.js'
import './fonts.js'
import './theme.css'

// Signed out (or Keycloak unreachable): the public landing page; its login buttons come back to this URL.
const signedIn = await kc.init({ onLoad: 'check-sso', pkceMethod: 'S256', checkLoginIframe: false }).catch(() => false)
if (signedIn) {
  await startupConfig(api)
  createApp(App).mount('#app')
} else {
  const { showLanding } = await import('./features/landing/landing.js')
  await showLanding(document.getElementById('app'), { login: (opts) => kc.login(opts) })
}

// SPDX-License-Identifier: Apache-2.0
import { createApp } from 'vue'
import App from './App.vue'
import { kc, api } from './core/api.ts'
import { startupConfig } from './core/terms.ts'
import './fonts.ts'
import './theme.css'

// Signed out (or Keycloak unreachable): the front door; its login button comes back to this URL.
const signedIn = await kc.init({ onLoad: 'check-sso', pkceMethod: 'S256', checkLoginIframe: false }).catch(() => false)
if (signedIn) {
  await startupConfig(api)
  createApp(App).mount('#app')
} else {
  // A broken front door must not leave a blank page: fall back to the login screen.
  try { await (await import('./features/front/front.ts')).showFront((opts) => kc.login(opts)) } catch { await kc.login() }
}

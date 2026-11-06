// SPDX-License-Identifier: Apache-2.0
import { createApp } from 'vue'
import App from './App.vue'
import { kc, api } from './core/api.js'
import { startupConfig } from './core/terms.js'
import '@fontsource-variable/inter'
import './theme.css'

await kc.init({ onLoad: 'login-required', pkceMethod: 'S256', checkLoginIframe: false })
await startupConfig(api)
createApp(App).mount('#app')

// SPDX-License-Identifier: Apache-2.0
import { createApp } from 'vue'
import App from './App.vue'
import { kc, api } from './core/api.js'
import { startupConfig } from './core/terms.js'
import '@fontsource-variable/inter'
import '@fontsource/be-vietnam-pro/vietnamese-400.css'
import '@fontsource/be-vietnam-pro/vietnamese-500.css'
import '@fontsource/be-vietnam-pro/vietnamese-600.css'
import '@fontsource/be-vietnam-pro/vietnamese-700.css'
import '@fontsource/be-vietnam-pro/latin-400.css'
import '@fontsource/be-vietnam-pro/latin-500.css'
import '@fontsource/be-vietnam-pro/latin-600.css'
import '@fontsource/be-vietnam-pro/latin-700.css'
import '@fontsource-variable/plus-jakarta-sans'
import './theme.css'

await kc.init({ onLoad: 'login-required', pkceMethod: 'S256', checkLoginIframe: false })
await startupConfig(api)
createApp(App).mount('#app')

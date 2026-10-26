// SPDX-License-Identifier: Apache-2.0
import { createApp } from 'vue'
import App from './App.vue'
import { kc } from './api.js'
import './style.css'

await kc.init({ onLoad: 'login-required', pkceMethod: 'S256', checkLoginIframe: false })
createApp(App).mount('#app')

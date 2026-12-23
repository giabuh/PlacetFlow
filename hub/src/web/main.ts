// SPDX-License-Identifier: Apache-2.0
import { createApp } from 'vue'
import App from './App.vue'
import { router } from './router.ts'
import './fonts.ts'
import './theme.css'

createApp(App).use(router).mount('#app')

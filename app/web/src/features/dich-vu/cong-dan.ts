// SPDX-License-Identifier: Apache-2.0
// The citizen's pages: list of services, the form, the number. Signed out: no Keycloak, no core/api.ts.
import '@fontsource/be-vietnam-pro/vietnamese-400.css'
import '@fontsource/be-vietnam-pro/vietnamese-600.css'
import '@fontsource/be-vietnam-pro/vietnamese-700.css'
import '@fontsource/be-vietnam-pro/vietnamese-800.css'
import '@fontsource/be-vietnam-pro/latin-400.css'
import '@fontsource/be-vietnam-pro/latin-600.css'
import '@fontsource/be-vietnam-pro/latin-700.css'
import '@fontsource/be-vietnam-pro/latin-800.css'
import '@fontsource-variable/plus-jakarta-sans'
import '../../theme.css'
import { createApp } from 'vue'
import CongDan from './CongDan.vue'

createApp(CongDan).mount('#app')

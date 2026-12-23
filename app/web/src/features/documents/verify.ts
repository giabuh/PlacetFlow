// SPDX-License-Identifier: Apache-2.0
// Public verification page: signed out, no Keycloak, no core/api.ts.
import '../../fonts.ts'
import '../../theme.css'
import { createApp } from 'vue'
import PaperCheck from './PaperCheck.vue'

createApp(PaperCheck).mount('#app')

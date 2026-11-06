// SPDX-License-Identifier: Apache-2.0
// Development-only page listing the design tokens and the shared components (not part of the build).
import { createApp } from 'vue'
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
import '../src/theme.css'
import Gallery from './Gallery.vue'

createApp(Gallery).mount('#app')
